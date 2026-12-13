import type { PGlite } from '@electric-sql/pglite';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { consentEvents, events, sessions, userEvents, visitorDaySalts } from '#lib/server/db/schema/analytics/index.ts';
import { user } from '#lib/server/db/schema/auth/_better-auth.ts';
import type { ConsentTier } from '#lib/types/db-enums.ts';

let testClient: PGlite;

vi.mock('#lib/server/db/index.ts', async () => {
	const { createTestDb } = await import('#lib/server/test/db.ts');
	const { db, client } = await createTestDb();
	testClient = client;
	return { db };
});

/**
 * The hook defers its writes through `waitUntil`, which off-Vercel degrades to
 * plain fire-and-forget — so `await analyticsCollector(...)` returns before the
 * INSERT lands and any assertion on rows would race. Capture the deferred work
 * instead of sleeping on it, so the write-gate tests below are deterministic.
 */
const deferredWork = vi.hoisted(() => [] as Promise<unknown>[]);
vi.mock('@vercel/functions', () => ({
	waitUntil: (promise: Promise<unknown>) => {
		deferredWork.push(promise);
	},
}));

/**
 * The bot lane buffers into Redis, which these tests do not have. Capture the call
 * instead: the claim under test is which requests enter the lane, not how it buffers.
 */
const bufferBotHit = vi.hoisted(() => vi.fn(async () => {}));
vi.mock('./bot-hit-buffer', () => ({ bufferBotHit }));

const countPageRequest = vi.hoisted(() => vi.fn(async () => {}));
vi.mock('./page-request-buffer', () => ({ countPageRequest }));

vi.mock('$app/paths', () => ({
	match: vi.fn(async (path: string) =>
		path.startsWith('/blog') ? { id: '/[[locale=locale]]/(public)/blog', params: {} } : null,
	),
}));

async function flushDeferred(): Promise<void> {
	await Promise.allSettled(deferredWork.splice(0));
}

// vitest mocks $app/env with dev:true, and the collectors are muted in
// dev unless this override is set (they share one database with production).
// Opt the whole suite in; the dev-gate describe block below flips it off
// per-test to assert the refusal itself.
process.env.ANALYTICS_DEV_TRACKING = 'true';

const { db } = await import('#lib/server/db/index.ts');
const { parseConsentTier, hasConsent, hashVisitorId, deriveCookielessSessionId } = await import('./consent');
const { deriveVisitorId, forgetVisitorDayKey } = await import('./visitor');
const {
	isBot,
	isBrowserNavigation,
	isExcludedPath,
	isPrefetch,
	isSamePageDataReload,
	stripLocalePrefix,
	userLaneSurface,
	LOCALE_SEGMENTS,
} = await import('#lib/analytics/collect-policy.ts');
const { classifyUserAgent, geoFromHeaders } = await import('./enrich');
const { isKnownEvent, sanitizeProperties, templateRoute } = await import('./event-schema');
const { recordEvent, upsertSession } = await import('#lib/server/db/analytics/mutations.ts');
const { getAudienceBreakdown, getCommandUsage } = await import('#lib/server/db/analytics/aggregations.ts');
const { analyticsCollector } = await import('./collector.hook');
const { analyticsCleanup } = await import('#lib/server/jobs/analytics-cleanup.ts');
const { CONSENT_COOKIE } = await import('./config');
const { retentionDays } = await import('#lib/server/retention/index.ts');

afterAll(async () => {
	delete process.env.ANALYTICS_DEV_TRACKING;
	await testClient?.close();
});

describe('parseConsentTier', () => {
	it('returns necessary when cookie is undefined — deny-by-default', () => {
		expect(parseConsentTier(undefined)).toBe('necessary');
	});

	it('returns necessary for empty string — cleared cookie', () => {
		expect(parseConsentTier('')).toBe('necessary');
	});

	it('returns necessary for unknown value — never accidentally grants analytics', () => {
		// An attacker or typo must not escalate to analytics tier
		expect(parseConsentTier('granted')).toBe('necessary');
		expect(parseConsentTier('full_consent')).toBe('necessary');
		expect(parseConsentTier('true')).toBe('necessary');
		expect(parseConsentTier('1')).toBe('necessary');
	});

	it('accepts both valid tiers verbatim', () => {
		expect(parseConsentTier('necessary')).toBe('necessary');
		expect(parseConsentTier('analytics')).toBe('analytics');
	});

	it('denies the retired `full` tier rather than mapping it to analytics', () => {
		// A visitor holding an old `full` cookie consented to a description of the
		// processing that no longer exists. Re-asking is correct; silently crediting
		// them with consent they never gave to the CURRENT description is not.
		expect(parseConsentTier('full')).toBe('necessary');
	});
});

describe('hasConsent', () => {
	it('necessary tier does NOT satisfy analytics requirement — GDPR gate', () => {
		expect(hasConsent('necessary', 'analytics')).toBe(false);
	});

	it('analytics tier satisfies analytics requirement', () => {
		expect(hasConsent('analytics', 'analytics')).toBe(true);
	});

	it('necessary satisfies necessary — strictly necessary always allowed', () => {
		expect(hasConsent('necessary', 'necessary')).toBe(true);
	});

	it('analytics satisfies necessary — higher tier is a superset', () => {
		expect(hasConsent('analytics', 'necessary')).toBe(true);
	});
});

describe('hashVisitorId', () => {
	const SALT = 'test-analytics-visitor-salt';

	it('returns a string prefixed with v2_ and 32 hex chars', async () => {
		const h = await hashVisitorId('1.2.3.4:Mozilla/5.0', SALT);
		expect(h).toMatch(/^v2_[0-9a-f]{32}$/);
	});

	it('is deterministic — same input and salt produce same hash', async () => {
		const input = '5.6.7.8:Chrome/120';
		expect(await hashVisitorId(input, SALT)).toBe(await hashVisitorId(input, SALT));
	});

	it('different inputs produce different hashes — no trivial collision', async () => {
		const a = await hashVisitorId('1.1.1.1:Chrome', SALT);
		const b = await hashVisitorId('1.1.1.2:Chrome', SALT);
		expect(a).not.toBe(b);
	});

	it('raw IP address is not present verbatim in the output — IP never reaches DB', async () => {
		const ip = '203.0.113.42';
		const hash = await hashVisitorId(`${ip}:SomeUA`, SALT);
		expect(hash).not.toContain(ip);
		expect(hash).toMatch(/^v2_[0-9a-f]{32}$/);
	});

	/**
	 * The property that matters: without the key, an attacker holding a database
	 * dump cannot sweep the IPv4 space against a small set of real UA strings and
	 * recover (IP, UA) pairs. An unkeyed digest inverts on a
	 * laptop.
	 */
	it('is KEYED — a different salt yields a different id for the same visitor', async () => {
		const input = '203.0.113.7:Mozilla/5.0';
		expect(await hashVisitorId(input, 'salt-a')).not.toBe(await hashVisitorId(input, 'salt-b'));
	});

	it('is not reproducible as a bare SHA-256 of the input', async () => {
		// Pins the construction itself: if someone reverts to crypto.subtle.digest
		// the output would match this and the test fails.
		const input = '198.51.100.9:UA';
		const bare = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
		const bareHex = Array.from(new Uint8Array(bare))
			.map((b) => b.toString(16).padStart(2, '0'))
			.join('');
		const keyed = await hashVisitorId(input, SALT);
		expect(keyed).not.toBe(`v2_${bareHex.slice(0, 32)}`);
		expect(keyed.slice(3)).not.toBe(bareHex.slice(0, 32));
	});

	it('does not rotate on its own — cross-day unique counts stay meaningful', async () => {
		// Deliberately unlike mcp/telemetry/client-key.ts, which folds the UTC day
		// into its input. Here that would multiply the distinct-visitor count over
		// a 90-day range by the number of days. Salt rotation is the control
		// instead, at or above the 60-day retention window.
		const input = '203.0.113.11:Chrome';
		const today = await hashVisitorId(input, SALT);
		vi.useFakeTimers();
		try {
			const later = new Date();
			later.setUTCDate(later.getUTCDate() + 1);
			vi.setSystemTime(later);
			expect(await hashVisitorId(input, SALT)).toBe(today);
		} finally {
			vi.useRealTimers();
		}
	});
});

describe('deriveVisitorId — one key per UTC day, unrecoverable once its salt is gone', () => {
	beforeEach(async () => {
		forgetVisitorDayKey();
		await db.delete(visitorDaySalts);
	});

	it('produces the per-day keyed construction', async () => {
		expect(await deriveVisitorId('203.0.113.4', 'Mozilla/5.0')).toMatch(/^v2_[0-9a-f]{32}$/);
	});

	it('agrees across lanes and instances for the same connection on the same day', async () => {
		const day = new Date('2026-12-13T08:00:00Z');
		const a = await deriveVisitorId('203.0.113.4', 'Mozilla/5.0', day);
		forgetVisitorDayKey();
		const b = await deriveVisitorId('203.0.113.4', 'Mozilla/5.0', new Date('2026-12-13T22:00:00Z'));
		expect(a).toBe(b);
		expect(await db.select().from(visitorDaySalts)).toHaveLength(1);
	});

	it('links nothing across days: the same connection gets a new id the next UTC day', async () => {
		const monday = await deriveVisitorId('203.0.113.4', 'Mozilla/5.0', new Date('2026-12-14T23:59:00Z'));
		const tuesday = await deriveVisitorId('203.0.113.4', 'Mozilla/5.0', new Date('2026-12-15T00:01:00Z'));
		expect(tuesday).not.toBe(monday);
	});

	it("deletes the previous days' salts when a new day's salt is created", async () => {
		await deriveVisitorId('203.0.113.4', 'Mozilla/5.0', new Date('2026-12-14T12:00:00Z'));
		await deriveVisitorId('203.0.113.4', 'Mozilla/5.0', new Date('2026-12-15T12:00:00Z'));
		const days = (await db.select().from(visitorDaySalts)).map((row) => row.day);
		expect(days).toEqual(['2026-12-15']);
	});

	it('cannot recompute a past id once its salt is swept, even with the same address and browser', async () => {
		const day = new Date('2026-12-14T12:00:00Z');
		const before = await deriveVisitorId('203.0.113.4', 'Mozilla/5.0', day);
		await db.delete(visitorDaySalts);
		forgetVisitorDayKey();
		expect(await deriveVisitorId('203.0.113.4', 'Mozilla/5.0', day)).not.toBe(before);
	});

	it('the retention sweep removes salts older than its window', async () => {
		await db.insert(visitorDaySalts).values([
			{ day: '2020-01-01', salt: 'a'.repeat(64) },
			{ day: new Date().toISOString().slice(0, 10), salt: 'b'.repeat(64) },
		]);
		await analyticsCleanup();
		const days = (await db.select().from(visitorDaySalts)).map((row) => row.day);
		expect(days).toEqual([new Date().toISOString().slice(0, 10)]);
	});
});

describe('deriveCookielessSessionId', () => {
	it('returns a session id in the same s_ + 16 hex format as cookie ids', async () => {
		const sid = await deriveCookielessSessionId('v_abc123def4567890');
		expect(sid).toMatch(/^s_[0-9a-f]{16}$/);
	});

	it('is deterministic within the same UTC day — page views group into one session', async () => {
		const a = await deriveCookielessSessionId('v_abc123def4567890');
		const b = await deriveCookielessSessionId('v_abc123def4567890');
		expect(a).toBe(b);
	});

	it('differs per visitor — no cross-visitor session merging', async () => {
		const a = await deriveCookielessSessionId('v_aaaaaaaaaaaaaaaa');
		const b = await deriveCookielessSessionId('v_bbbbbbbbbbbbbbbb');
		expect(a).not.toBe(b);
	});

	it('rotates at UTC midnight — same visitor, different day, different session', async () => {
		const sid = await deriveCookielessSessionId('v_abc123def4567890');
		vi.useFakeTimers();
		try {
			const tomorrow = new Date();
			tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
			vi.setSystemTime(tomorrow);
			const sidTomorrow = await deriveCookielessSessionId('v_abc123def4567890');
			expect(sidTomorrow).not.toBe(sid);
		} finally {
			vi.useRealTimers();
		}
	});
});

describe('isExcludedPath', () => {
	it.each([
		'/admin',
		'/admin/analytics',
		'/account',
		'/account/data',
		'/showcases/desk',
		'/showcases/desk/workspace',
		// Locale-prefixed variants are the SAME surfaces: a German-locale visit
		// to /account must not fall through into the lane it is barred from.
		'/de/admin',
		'/de/account/data',
		'/ru/showcases/desk',
		'/en/account',
	])('excludes the authenticated surface %s', (path) => {
		// Authenticated surfaces must never reach the anonymous lane: its legal
		// basis is assessed on the premise that its subjects are anonymous.
		expect(isExcludedPath(path)).toBe(true);
	});

	it.each(['/showcases/desktop', '/accounts', '/administer'])('admits %s — a prefix rule is a segment rule', (path) => {
		expect(isExcludedPath(path)).toBe(false);
	});

	it.each(['/api/analytics/journey', '/_app/immutable/chunk.js'])('excludes the internal path %s', (path) => {
		expect(isExcludedPath(path)).toBe(true);
	});

	it.each(['/favicon.ico', '/robots.txt', '/sitemap.xml'])('excludes the static asset %s', (path) => {
		expect(isExcludedPath(path)).toBe(true);
	});

	it.each([
		'/',
		'/blog',
		'/blog/some-post',
		'/showcases/analytics/overview',
		'/showcases/ui/dock',
		'/de/blog',
	])('admits the public page %s', (path) => {
		expect(isExcludedPath(path)).toBe(false);
	});
});

describe('stripLocalePrefix', () => {
	it('stays in sync with the Paraglide locale list', async () => {
		// The prefix list is duplicated so domain code does not import the i18n
		// runtime. Adding a locale to project.inlang without adding it here would
		// silently reopen the authenticated-surface hole for that locale only.
		const { locales } = await import('#lib/paraglide/runtime.js');
		expect([...LOCALE_SEGMENTS].sort()).toEqual([...locales].sort());
	});

	it.each([
		['/de/blog', '/blog'],
		['/ru/account/data', '/account/data'],
		['/de', '/'],
		['/blog', '/blog'],
		// Not a locale segment — a real page whose slug happens to be two chars.
		['/de-DE/blog', '/de-DE/blog'],
		['/design', '/design'],
	])('maps %s to %s', (path, expected) => {
		expect(stripLocalePrefix(path)).toBe(expected);
	});
});

describe('userLaneSurface', () => {
	it.each([
		['/account', 'account'],
		['/account/security', 'account'],
		['/de/account', 'account'],
		['/ru/account/data', 'account'],
		// The desk is in the identified lane so its command_invoked
		// events have somewhere to land; the anonymous lane still refuses it above.
		['/showcases/desk', 'desk'],
		['/de/showcases/desk', 'desk'],
	])('claims %s as %s', (path, surface) => {
		// A path is eligible for exactly one lane: refused by the anonymous lane
		// above and claimed here, in every locale, under its own surface.
		expect(userLaneSurface(path)).toBe(surface);
	});

	it.each(['/admin', '/blog', '/de/blog', '/showcases/deskto', '/desk'])('refuses %s', (path) => {
		expect(userLaneSurface(path)).toBeNull();
	});
});

describe('isBot', () => {
	it.each([
		'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
		'Mozilla/5.0 (X11; Linux x86_64) HeadlessChrome/120.0.0.0',
		'facebookexternalhit/1.1',
	])('flags %s', (ua) => {
		expect(isBot(ua)).toBe(true);
	});

	it.each([
		// HTTP client libraries — a pageview from one of these is never a person.
		'curl/8.5.0',
		'python-requests/2.31.0',
		'Go-http-client/2.0',
		'okhttp/4.12.0',
		'axios/1.6.7',
		// AI agents that do not carry a generic bot/crawler/spider token.
		'Mozilla/5.0 (compatible) anthropic-ai',
		'Mozilla/5.0 ChatGPT-User/1.0',
		'meta-externalagent/1.1',
		// Scanners and measurement.
		'Mozilla/5.0 zgrab/0.x',
		'Expanse, a Palo Alto Networks company',
	])('flags the non-declaring caller %s', (ua) => {
		expect(isBot(ua)).toBe(true);
	});

	it('admits an ordinary browser UA', () => {
		expect(isBot('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/120 Safari/537.36')).toBe(
			false,
		);
	});
});

describe('isBrowserNavigation', () => {
	it('admits a modern top-level navigation', () => {
		expect(isBrowserNavigation(new Headers({ 'sec-fetch-mode': 'navigate', 'sec-fetch-dest': 'document' }))).toBe(true);
	});

	it('admits navigate with no dest — mode alone is enough', () => {
		expect(isBrowserNavigation(new Headers({ 'sec-fetch-mode': 'navigate' }))).toBe(true);
	});

	it.each(['cors', 'no-cors', 'same-origin', 'websocket'])('refuses Sec-Fetch-Mode: %s', (mode) => {
		// Not a page load. Beacons and API calls must never count as pageviews.
		expect(isBrowserNavigation(new Headers({ 'sec-fetch-mode': mode }))).toBe(false);
	});

	it('refuses a navigation for a subresource dest', () => {
		expect(isBrowserNavigation(new Headers({ 'sec-fetch-mode': 'navigate', 'sec-fetch-dest': 'image' }))).toBe(false);
	});

	it('admits a legacy browser via the Accept + Accept-Language fallback', () => {
		// Pre-2020 engines send no Sec-Fetch-* at all. Absence is not evidence of a
		// bot, so the weaker pair a browser still always sends is checked instead.
		expect(
			isBrowserNavigation(
				new Headers({ accept: 'text/html,application/xhtml+xml,*/*;q=0.8', 'accept-language': 'de-DE,de;q=0.9' }),
			),
		).toBe(true);
	});

	it.each([
		// curl's defaults: wildcard Accept, no language.
		[{ accept: '*/*' }],
		// Asks for HTML but sends no language — the shape scripted clients produce.
		[{ accept: 'text/html' }],
		[{ 'accept-language': 'en-US' }],
		[{}],
	])('refuses the header-poor request %j', (headers) => {
		expect(isBrowserNavigation(new Headers(headers as Record<string, string>))).toBe(false);
	});

	it('refuses a spoofed browser UA that carries no browser headers', () => {
		// THE case the blocklist cannot catch and this function exists for: a real
		// Chrome User-Agent string sent by something that is not Chrome.
		const headers = new Headers({
			'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124 Safari/537.36',
			accept: '*/*',
		});
		expect(isBot(headers.get('user-agent') ?? '')).toBe(false);
		expect(isBrowserNavigation(headers)).toBe(false);
	});
});

describe('isPrefetch', () => {
	it('flags Sec-Purpose: prefetch', () => {
		expect(isPrefetch(new Headers({ 'sec-purpose': 'prefetch' }))).toBe(true);
	});

	it('flags Sec-Purpose: prefetch;prerender — substring, not equality', () => {
		// Speculation Rules sends `prefetch;prerender` for a prerender. Comparing
		// for equality admits every prerender as a real pageview, which is exactly
		// how sites inflated their own numbers when Chromium shipped speculative
		// loading on by default.
		expect(isPrefetch(new Headers({ 'sec-purpose': 'prefetch;prerender' }))).toBe(true);
	});

	it('flags the legacy Purpose header and SvelteKit prefetch header', () => {
		expect(isPrefetch(new Headers({ purpose: 'prefetch' }))).toBe(true);
		expect(isPrefetch(new Headers({ 'x-sveltekit-prefetch': '1' }))).toBe(true);
	});

	it('admits a normal navigation', () => {
		expect(isPrefetch(new Headers({ 'sec-fetch-dest': 'document' }))).toBe(false);
	});
});

describe('templateRoute', () => {
	it.each([
		['/[[locale=locale]]/(public)/blog/[slug]', '/blog/[slug]'],
		['/[[locale=locale]]/(public)/showcases/analytics/overview', '/showcases/analytics/overview'],
		['/[[locale=locale]]/(public)', '/'],
		['/[[locale=locale]]/account/data', '/account/data'],
	])('reduces %s to %s', (routeId, expected) => {
		expect(templateRoute(routeId)).toBe(expected);
	});

	it('collapses every article to one key — this is the whole point', () => {
		// Without templating, each published post becomes its own GROUP BY key and
		// the dashboard degrades in direct proportion to how much content exists.
		const a = templateRoute('/[[locale=locale]]/(public)/blog/[slug]');
		const b = templateRoute('/[[locale=locale]]/(public)/blog/[slug]');
		expect(a).toBe(b);
	});

	it('treats the same page in two locales as one page', () => {
		// The locale segment is stripped: /de/blog/x and /blog/x are one page seen
		// in two languages, not two pages.
		expect(templateRoute('/[[locale=locale]]/(public)/blog/[slug]')).toBe('/blog/[slug]');
	});

	it('normalises param matchers — [slug=string] and [slug] are one key', () => {
		expect(templateRoute('/(public)/x/[id=integer]')).toBe('/x/[id]');
	});

	it('returns a sentinel for an unmatched route rather than inventing one', () => {
		expect(templateRoute(null)).toBe('(unknown)');
	});
});

describe('sanitizeProperties', () => {
	it('strips keys the event never declared — a client cannot widen the schema', () => {
		const out = sanitizeProperties('scroll_depth', { bucket: '50', evil: 'x'.repeat(5000), nested: { a: 1 } });
		expect(out).toEqual({ bucket: '50' });
	});

	it('rejects an out-of-domain enum value', () => {
		expect(sanitizeProperties('scroll_depth', { bucket: '37' })).toEqual({});
	});

	it('truncates strings to their declared maximum', () => {
		const out = sanitizeProperties('dead_click', { target: 'a'.repeat(500) });
		expect((out.target as string).length).toBe(120);
	});

	it('clamps integers instead of dropping them — an outlier is still an observation', () => {
		expect(sanitizeProperties('engagement', { seconds: 999999 }).seconds).toBe(3600);
		expect(sanitizeProperties('engagement', { seconds: -5 }).seconds).toBe(0);
	});

	it('drops non-numeric values for integer properties', () => {
		expect(sanitizeProperties('engagement', { seconds: 'lots' })).toEqual({});
	});

	it('tolerates a null or non-object property bag', () => {
		expect(sanitizeProperties('dead_click', null)).toEqual({});
		expect(sanitizeProperties('dead_click', 'nope')).toEqual({});
	});

	it('form_abandon records which field, never any content', () => {
		// The distinction that keeps this lawful: WHICH field was abandoned is
		// behavioural data; what was typed into it may be special-category data.
		const out = sanitizeProperties('form_abandon', {
			form: 'signup',
			lastField: 'email',
			value: 'someone@example.com',
		});
		expect(out).toEqual({ form: 'signup', lastField: 'email' });
		expect(JSON.stringify(out)).not.toContain('example.com');
	});
});

describe('isKnownEvent', () => {
	it('accepts declared events', () => {
		expect(isKnownEvent('rage_click')).toBe(true);
		expect(isKnownEvent('engagement')).toBe(true);
	});

	it('rejects anything undeclared — unknown names are dropped at ingest', () => {
		expect(isKnownEvent('arbitrary_event')).toBe(false);
		expect(isKnownEvent('__proto__')).toBe(false);
	});
});

describe('geoFromHeaders', () => {
	it('reads and upper-cases the Vercel edge country header', () => {
		expect(geoFromHeaders(new Headers({ 'x-vercel-ip-country': 'de' }))).toBe('DE');
	});

	it('returns undefined off-platform — the header is absent in dev and in the container', () => {
		expect(geoFromHeaders(new Headers())).toBeUndefined();
	});

	it('rejects ZZ — Vercel emits it for addresses it cannot place', () => {
		// Storing ZZ would be noise dressed up as a country.
		expect(geoFromHeaders(new Headers({ 'x-vercel-ip-country': 'ZZ' }))).toBeUndefined();
	});

	it('rejects anything that is not two letters — the column is char(2)', () => {
		expect(geoFromHeaders(new Headers({ 'x-vercel-ip-country': 'DEU' }))).toBeUndefined();
		expect(geoFromHeaders(new Headers({ 'x-vercel-ip-country': '' }))).toBeUndefined();
		expect(geoFromHeaders(new Headers({ 'x-vercel-ip-country': '12' }))).toBeUndefined();
	});
});

describe('classifyUserAgent', () => {
	// Order is load-bearing: Edge advertises Chrome AND Safari, Chrome advertises
	// Safari, Opera advertises Chrome. Naive substring order misattributes all three.
	it.each([
		['Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36 Edg/120', 'edge'],
		['Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/120 Safari/537.36 OPR/106', 'opera'],
		['Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 SamsungBrowser/23 Chrome/115 Mobile Safari/537.36', 'samsung'],
		['Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:121.0) Gecko/20100101 Firefox/121.0', 'firefox'],
		['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/120 Safari/537.36', 'chrome'],
		['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/17.0 Safari/605.1.15', 'safari'],
		['some-unknown-client/1.0', 'other'],
	])('attributes %s to %s', (ua, expected) => {
		expect(classifyUserAgent(ua).browser).toBe(expected);
	});

	it.each([
		['Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1', 'mobile'],
		['Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36', 'mobile'],
		['Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1', 'tablet'],
		['Mozilla/5.0 (Linux; Android 13; SM-X700) AppleWebKit/537.36 Chrome/120 Safari/537.36', 'tablet'],
		['Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36', 'desktop'],
	])('classifies %s as %s', (ua, expected) => {
		expect(classifyUserAgent(ua).device).toBe(expected);
	});

	it('counts iPadOS 13+ Safari as desktop — an accepted, documented blind spot', () => {
		// iPadOS reports itself as Macintosh. Telling it apart needs a touch-points
		// or screen probe, which is exactly the added entropy this module refuses to
		// collect: the visitor hash's defensibility rests on adding none. A small
		// honest undercount of tablets beats a fingerprint.
		const ua = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/17.0 Safari/605.1.15';
		expect(classifyUserAgent(ua).device).toBe('desktop');
	});

	it('never returns a version number or the raw UA — bounded cardinality', () => {
		const { device, browser } = classifyUserAgent(
			'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.6099.129 Safari/537.36',
		);
		expect(browser).toBe('chrome');
		expect(device).toBe('desktop');
		expect(`${device}${browser}`).not.toMatch(/\d/);
	});
});

/**
 * The header shape a real browser sends on a top-level navigation.
 *
 * Every hook fixture must carry it: the collector requires
 * `isBrowserNavigation`, so a stub with only a User-Agent is refused before any
 * consent logic runs — and would make these tests pass for the wrong reason.
 */
const BROWSER_NAV_HEADERS = {
	'user-agent': 'Mozilla/5.0 (Test) Gecko/20100101',
	accept: 'text/html,application/xhtml+xml',
	'accept-language': 'en-US,en;q=0.9',
	'sec-fetch-mode': 'navigate',
	'sec-fetch-dest': 'document',
};

describe('analyticsCollector — session cookie requires analytics consent', () => {
	function makeEvent(consent?: string, existingSid?: string) {
		const jar = new Map<string, string>();
		if (consent) jar.set(CONSENT_COOKIE, consent);
		if (existingSid) jar.set('_v10r_sid', existingSid);
		const set = vi.fn((name: string, value: string) => jar.set(name, value));
		const del = vi.fn((name: string) => jar.delete(name));
		const event = {
			url: new URL('https://example.com/blog'),
			request: new Request('https://example.com/blog', { headers: BROWSER_NAV_HEADERS }),
			cookies: { get: (n: string) => jar.get(n), set, delete: del },
			getClientAddress: () => '203.0.113.5',
			// SvelteKit populates this once the request is matched to a route; the
			// collector reads it to derive the templated, cardinality-bounded key.
			route: { id: '/[[locale=locale]]/(public)/blog' },
			locals: {},
		};
		return { event, set, del };
	}

	const resolve = async () => new Response('ok');

	it('does NOT set _v10r_sid without consent — deny-by-default', async () => {
		const { event, set } = makeEvent(undefined);
		// biome-ignore lint/suspicious/noExplicitAny: minimal RequestEvent stub
		await analyticsCollector({ event: event as any, resolve: resolve as any });
		expect(set).not.toHaveBeenCalled();
	});

	it('does NOT set _v10r_sid at necessary tier', async () => {
		const { event, set } = makeEvent('necessary');
		// biome-ignore lint/suspicious/noExplicitAny: minimal RequestEvent stub
		await analyticsCollector({ event: event as any, resolve: resolve as any });
		expect(set).not.toHaveBeenCalled();
	});

	it('sets _v10r_sid at analytics tier', async () => {
		const { event, set } = makeEvent('analytics');
		// biome-ignore lint/suspicious/noExplicitAny: minimal RequestEvent stub
		await analyticsCollector({ event: event as any, resolve: resolve as any });
		expect(set).toHaveBeenCalledWith(
			'_v10r_sid',
			expect.stringMatching(/^s_/),
			expect.objectContaining({ httpOnly: true }),
		);
	});

	it('deletes a stale _v10r_sid after consent is withdrawn', async () => {
		const { event, del } = makeEvent('necessary', 's_stalecookie123456');
		// biome-ignore lint/suspicious/noExplicitAny: minimal RequestEvent stub
		await analyticsCollector({ event: event as any, resolve: resolve as any });
		expect(del).toHaveBeenCalledWith('_v10r_sid', { path: '/' });
	});
});

describe('analyticsCollector — below the analytics tier a render is counted, not recorded', () => {
	function makeEvent(consent?: string) {
		const jar = new Map<string, string>();
		if (consent) jar.set(CONSENT_COOKIE, consent);
		return {
			url: new URL('https://example.com/blog'),
			request: new Request('https://example.com/blog', {
				headers: { ...BROWSER_NAV_HEADERS, 'x-vercel-ip-country': 'DE' },
			}),
			cookies: { get: (n: string) => jar.get(n), set: vi.fn(), delete: vi.fn() },
			getClientAddress: () => '203.0.113.5',
			route: { id: '/[[locale=locale]]/(public)/blog' },
			locals: {},
		};
	}
	const served = async () => new Response('ok');

	beforeEach(async () => {
		await flushDeferred();
		await db.delete(events);
		await db.delete(sessions);
		countPageRequest.mockClear();
	});

	it('writes no event and no session without consent, and counts the request', async () => {
		// biome-ignore lint/suspicious/noExplicitAny: minimal RequestEvent stub
		await analyticsCollector({ event: makeEvent() as any, resolve: served as any });
		await flushDeferred();
		expect(await db.select().from(events)).toHaveLength(0);
		expect(await db.select().from(sessions)).toHaveLength(0);
		expect(countPageRequest).toHaveBeenCalledWith('/blog', 'DE');
	});

	it('at the analytics tier it records the row and counts the request too', async () => {
		// biome-ignore lint/suspicious/noExplicitAny: minimal RequestEvent stub
		await analyticsCollector({ event: makeEvent('analytics') as any, resolve: served as any });
		await flushDeferred();
		expect(await db.select().from(events)).toHaveLength(1);
		expect(countPageRequest).toHaveBeenCalledTimes(1);
	});

	it('counts nothing for a miss', async () => {
		const missed = async () => new Response('gone', { status: 404 });
		// biome-ignore lint/suspicious/noExplicitAny: minimal RequestEvent stub
		await analyticsCollector({ event: makeEvent() as any, resolve: missed as any });
		await flushDeferred();
		expect(countPageRequest).not.toHaveBeenCalled();
	});
});

describe('analyticsCollector — misses write nothing', () => {
	function makeEvent(routeId: string | null) {
		const jar = new Map<string, string>([[CONSENT_COOKIE, 'analytics']]);
		return {
			url: new URL('https://example.com/blog'),
			request: new Request('https://example.com/blog', { headers: BROWSER_NAV_HEADERS }),
			cookies: { get: (n: string) => jar.get(n), set: vi.fn(), delete: vi.fn() },
			getClientAddress: () => '203.0.113.5',
			route: { id: routeId },
			locals: {},
		};
	}

	const served = async () => new Response('ok');
	const missed = async () => new Response('gone', { status: 404 });

	beforeEach(async () => {
		// DRAIN, do not discard. `waitUntil` receives a promise that is already
		// running, so `deferredWork.length = 0` only drops our handle on it — the
		// INSERT is still in flight and lands whenever PGlite gets to it. The
		// describe block above leaves four of them queued, and they arrived
		// mid-test here, so a block that had written exactly one row saw five.
		await flushDeferred();
		await db.delete(events);
		await db.delete(sessions);
	});

	it('writes nothing when SvelteKit matched no route (scanner probe)', async () => {
		const event = makeEvent(null);
		// biome-ignore lint/suspicious/noExplicitAny: minimal RequestEvent stub
		await analyticsCollector({ event: event as any, resolve: missed as any });
		await flushDeferred();
		expect(await db.select().from(events)).toHaveLength(0);
	});

	it('writes nothing when a route matched but the load rejected it', async () => {
		// The case a route-id check alone misses: /blog/[slug] for a dead slug
		// matches a route, so the path looks legitimate and is the more useful one
		// to spam.
		const event = makeEvent('/[[locale=locale]]/(public)/blog/[slug]');
		// biome-ignore lint/suspicious/noExplicitAny: minimal RequestEvent stub
		await analyticsCollector({ event: event as any, resolve: missed as any });
		await flushDeferred();
		expect(await db.select().from(events)).toHaveLength(0);
	});

	it('still writes for a served page', async () => {
		const event = makeEvent('/[[locale=locale]]/(public)/blog');
		// biome-ignore lint/suspicious/noExplicitAny: minimal RequestEvent stub
		await analyticsCollector({ event: event as any, resolve: served as any });
		await flushDeferred();
		expect(await db.select().from(events)).toHaveLength(1);
	});
});

/**
 * Every client-side navigation fetches `__data.json` with `Sec-Fetch-Mode: cors`, and
 * SvelteKit strips the suffix before the hook sees the path — so the bot lane's
 * header-shape test would file each human click as a bot hit, and in the user lane
 * a page refetching its own data would count as a second view.
 */
describe('analyticsCollector — page-data requests', () => {
	const USER_ID = 'usr_data_request_lane';
	const DATA_FETCH_HEADERS = {
		'user-agent': 'Mozilla/5.0 (Test) Gecko/20100101',
		accept: '*/*',
		'accept-language': 'en-US,en;q=0.9',
		'sec-fetch-mode': 'cors',
		'sec-fetch-dest': 'empty',
	};

	function makeEvent(opts: {
		path: string;
		routeId: string;
		isDataRequest: boolean;
		headers: Record<string, string>;
		referer?: string;
		userId?: string;
		consent?: ConsentTier;
	}) {
		const headers = { ...opts.headers, ...(opts.referer ? { referer: opts.referer } : {}) };
		return {
			url: new URL(`https://example.com${opts.path}`),
			request: new Request(`https://example.com${opts.path}`, { headers }),
			cookies: { get: () => undefined, set: vi.fn(), delete: vi.fn() },
			getClientAddress: () => '203.0.113.5',
			route: { id: opts.routeId },
			isDataRequest: opts.isDataRequest,
			locals: { user: opts.userId ? { id: opts.userId } : null, consentTier: opts.consent ?? 'analytics' },
		};
	}

	const served = async () => new Response('ok');

	async function collect(event: ReturnType<typeof makeEvent>) {
		// biome-ignore lint/suspicious/noExplicitAny: minimal RequestEvent stub
		await analyticsCollector({ event: event as any, resolve: served as any });
		await flushDeferred();
	}

	beforeEach(async () => {
		await flushDeferred();
		bufferBotHit.mockClear();
		await db.delete(userEvents);
		await db.delete(user).where(eq(user.id, USER_ID));
		await db.insert(user).values({ id: USER_ID, name: 'Data Lane', email: 'data-lane@example.com' });
	});

	it('does not file a human client-side navigation as a bot hit', async () => {
		await collect(
			makeEvent({
				path: '/blog/some-post',
				routeId: '/[[locale=locale]]/(public)/blog/[slug]',
				isDataRequest: true,
				headers: DATA_FETCH_HEADERS,
				referer: 'https://example.com/blog',
			}),
		);
		expect(bufferBotHit).not.toHaveBeenCalled();
	});

	it('still files a non-browser document fetch and a declared bot fetching page data', async () => {
		await collect(
			makeEvent({
				path: '/blog',
				routeId: '/[[locale=locale]]/(public)/blog',
				isDataRequest: false,
				headers: { 'user-agent': 'Mozilla/5.0 (Test)', accept: '*/*' },
			}),
		);
		await collect(
			makeEvent({
				path: '/blog',
				routeId: '/[[locale=locale]]/(public)/blog',
				isDataRequest: true,
				headers: { ...DATA_FETCH_HEADERS, 'user-agent': 'Mozilla/5.0 (compatible; Googlebot/2.1)' },
			}),
		);
		expect(bufferBotHit).toHaveBeenCalledTimes(2);
	});

	it('counts an ssr=false page once: the document, not its hydration fetch', async () => {
		await collect(
			makeEvent({
				path: '/showcases/desk',
				routeId: '/[[locale=locale]]/(public)/showcases/desk',
				isDataRequest: false,
				headers: BROWSER_NAV_HEADERS,
				userId: USER_ID,
			}),
		);
		await collect(
			makeEvent({
				path: '/showcases/desk',
				routeId: '/[[locale=locale]]/(public)/showcases/desk',
				isDataRequest: true,
				headers: DATA_FETCH_HEADERS,
				referer: 'https://example.com/showcases/desk',
				userId: USER_ID,
			}),
		);
		expect(await db.select().from(userEvents)).toHaveLength(1);
	});

	it('an account is not consent: below the analytics tier a signed-in page view writes nothing', async () => {
		await collect(
			makeEvent({
				path: '/account',
				routeId: '/[[locale=locale]]/account',
				isDataRequest: false,
				headers: BROWSER_NAV_HEADERS,
				userId: USER_ID,
				consent: 'necessary',
			}),
		);
		expect(await db.select().from(userEvents)).toHaveLength(0);
	});

	it('counts a client-side navigation, but not a refresh of the page on screen', async () => {
		const navigation = makeEvent({
			path: '/account/data',
			routeId: '/[[locale=locale]]/account/data',
			isDataRequest: true,
			headers: DATA_FETCH_HEADERS,
			referer: 'https://example.com/account',
			userId: USER_ID,
		});
		await collect(navigation);
		const invalidation = makeEvent({
			path: '/account/data',
			routeId: '/[[locale=locale]]/account/data',
			isDataRequest: true,
			headers: DATA_FETCH_HEADERS,
			referer: 'https://example.com/account/data',
			userId: USER_ID,
		});
		await collect(invalidation);

		const rows = await db.select().from(userEvents);
		expect(rows).toHaveLength(1);
		expect(rows[0].path).toBe('/account/data');
	});
});

describe('isSamePageDataReload', () => {
	const at = (href: string) => new URL(href);
	const from = (referer?: string) => new Headers(referer ? { referer } : {});

	it('is true when the referer is the page whose data is fetched', () => {
		expect(isSamePageDataReload(at('https://example.com/desk'), from('https://example.com/desk'))).toBe(true);
	});

	it('is false for a navigation from another page', () => {
		expect(isSamePageDataReload(at('https://example.com/account/data'), from('https://example.com/account'))).toBe(
			false,
		);
	});

	it('treats a changed query as a new page, and ignores how SvelteKit re-serialized it', () => {
		expect(isSamePageDataReload(at('https://example.com/search?q=b'), from('https://example.com/search?q=a'))).toBe(
			false,
		);
		expect(
			isSamePageDataReload(at('https://example.com/search?q=a+b'), from('https://example.com/search?q=a%20b')),
		).toBe(true);
	});

	it('is false without a usable referer, or from another origin', () => {
		expect(isSamePageDataReload(at('https://example.com/desk'), from())).toBe(false);
		expect(isSamePageDataReload(at('https://example.com/desk'), from('not a url'))).toBe(false);
		expect(isSamePageDataReload(at('https://example.com/desk'), from('https://elsewhere.test/desk'))).toBe(false);
	});
});

/**
 * There is exactly one database across environments (NEON_DATABASE_URL_PROD by
 * construction), so a dev server would write localhost browsing into
 * production analytics. vitest runs with dev:true, which is what makes the
 * refusal assertable here at all.
 */
describe('dev gate — collectors refuse in dev without ANALYTICS_DEV_TRACKING', () => {
	beforeEach(async () => {
		delete process.env.ANALYTICS_DEV_TRACKING;
		await flushDeferred();
		await db.delete(events);
		await db.delete(sessions);
	});

	afterEach(() => {
		process.env.ANALYTICS_DEV_TRACKING = 'true';
	});

	it('hook writes nothing and touches no cookie', async () => {
		const jar = new Map<string, string>([[CONSENT_COOKIE, 'analytics']]);
		const set = vi.fn();
		const event = {
			url: new URL('https://example.com/blog'),
			request: new Request('https://example.com/blog', { headers: BROWSER_NAV_HEADERS }),
			cookies: { get: (n: string) => jar.get(n), set, delete: vi.fn() },
			getClientAddress: () => '203.0.113.5',
			route: { id: '/[[locale=locale]]/(public)/blog' },
			locals: {},
		};
		// biome-ignore lint/suspicious/noExplicitAny: minimal RequestEvent stub
		await analyticsCollector({ event: event as any, resolve: (async () => new Response('ok')) as any });
		await flushDeferred();
		expect(await db.select().from(events)).toHaveLength(0);
		expect(set).not.toHaveBeenCalled();
	});

	it('journey beacon endpoint answers 204 before reading anything', async () => {
		const { POST } = await import('../../../routes/api/analytics/journey/+server');
		const event = {
			request: new Request('https://example.com/api/analytics/journey', { method: 'POST' }),
		};
		// biome-ignore lint/suspicious/noExplicitAny: gate returns before the rest of the event is touched
		const response = await POST(event as any);
		expect(response.status).toBe(204);
		expect(await db.select().from(events)).toHaveLength(0);
	});
});

/**
 * The initial hydration firing is the
 * server hook's row; a client (current, or a stale cached bundle predating the
 * skip) must not be able to add a second one through the beacon.
 */
describe('journey endpoint — navigationType filter', () => {
	function makeJourneyEvent(batch: unknown) {
		const jar = new Map<string, string>([['_v10r_sid', 's_journeytest12345']]);
		return {
			url: new URL('https://example.com/api/analytics/journey'),
			request: new Request('https://example.com/api/analytics/journey', {
				method: 'POST',
				body: JSON.stringify(batch),
				headers: { 'content-type': 'application/json', 'user-agent': 'Mozilla/5.0 (Test) Gecko/20100101' },
			}),
			cookies: { get: (n: string) => jar.get(n) },
			getClientAddress: () => '203.0.113.5',
			locals: { consentTier: 'analytics', clientIp: '203.0.113.5' },
		};
	}

	const spaEvent = (path: string, navigationType: 'enter' | 'spa') => ({
		eventId: crypto.randomUUID(),
		path,
		referrer: null,
		occurredAt: new Date().toISOString(),
		navigationType,
	});

	beforeEach(async () => {
		await flushDeferred();
		await db.delete(events);
		await db.delete(sessions);
	});

	it("drops 'enter' events and keeps 'spa' events from the same batch", async () => {
		const { POST } = await import('../../../routes/api/analytics/journey/+server');
		const batch = { events: [spaEvent('/blog', 'enter'), spaEvent('/docs', 'spa')] };
		// biome-ignore lint/suspicious/noExplicitAny: minimal RequestEvent stub
		const response = await POST(makeJourneyEvent(batch) as any);
		expect(response.status).toBe(204);
		const rows = await db.select().from(events);
		expect(rows).toHaveLength(1);
		expect(rows[0].path).toBe('/docs');
		// the session page count must not include the dropped enter event
		const sessionRows = await db.select().from(sessions);
		expect(sessionRows[0].pageCount).toBe(1);
	});

	it('an all-enter batch writes nothing at all', async () => {
		const { POST } = await import('../../../routes/api/analytics/journey/+server');
		const batch = { events: [spaEvent('/blog', 'enter')] };
		// biome-ignore lint/suspicious/noExplicitAny: minimal RequestEvent stub
		const response = await POST(makeJourneyEvent(batch) as any);
		expect(response.status).toBe(204);
		expect(await db.select().from(events)).toHaveLength(0);
		expect(await db.select().from(sessions)).toHaveLength(0);
	});
});

describe("collect endpoint — a signed-in user's desk events take the identified lane", () => {
	const USER_ID = 'usr_collect_lane_1';

	function makeCollectEvent(batch: unknown, opts: { signedIn: boolean; consent: 'necessary' | 'analytics' }) {
		const jar = new Map<string, string>(opts.consent === 'analytics' ? [['_v10r_sid', 's_collectlane12345']] : []);
		return {
			url: new URL('https://example.com/api/analytics/journey/collect'),
			request: new Request('https://example.com/api/analytics/journey/collect', {
				method: 'POST',
				body: JSON.stringify(batch),
				headers: { 'content-type': 'application/json', 'user-agent': 'Mozilla/5.0 (Test) Gecko/20100101' },
			}),
			cookies: { get: (n: string) => jar.get(n) },
			getClientAddress: () => '203.0.113.9',
			locals: {
				consentTier: opts.consent,
				clientIp: '203.0.113.9',
				user: opts.signedIn ? { id: USER_ID } : null,
			},
		};
	}

	const command = (path: string, route: string, via: string, cmd: string) => ({
		eventId: crypto.randomUUID(),
		kind: 'action',
		name: 'command_invoked',
		path,
		route,
		props: { via, command: cmd },
		occurredAt: new Date().toISOString(),
	});

	beforeEach(async () => {
		await flushDeferred();
		await db.delete(userEvents);
		await db.delete(events);
		await db.delete(sessions);
		await db.delete(user).where(eq(user.id, USER_ID));
		await db.insert(user).values({ id: USER_ID, name: 'Lane Tester', email: 'lane@example.com' });
	});

	it('routes /showcases/desk rows to user_events under the user id and public rows to the anonymous lane', async () => {
		const { POST } = await import('../../../routes/api/analytics/journey/collect/+server');
		const batch = {
			events: [
				command('/showcases/desk', '/showcases/desk', 'menu', 'File › Save'),
				command('/showcases/desk', '/showcases/desk', 'shortcut', 'File › Save'),
				command('/docs', '/docs', 'palette', 'panel › Explorer'),
			],
		};
		// biome-ignore lint/suspicious/noExplicitAny: minimal RequestEvent stub
		const response = await POST(makeCollectEvent(batch, { signedIn: true, consent: 'analytics' }) as any);
		expect(response.status).toBe(204);

		const identified = await db.select().from(userEvents);
		expect(identified).toHaveLength(2);
		expect(identified.every((r) => r.userId === USER_ID && r.surface === 'desk' && r.eventType === 'action')).toBe(
			true,
		);
		expect(identified[0].metadata).toEqual({ event: 'command_invoked', via: 'menu', command: 'File › Save' });

		const anonymous = await db.select().from(events);
		expect(anonymous).toHaveLength(1);
		expect(anonymous[0].path).toBe('/docs');
		// The wall: no visitor hash on the identified side, no user id on the anonymous side.
		expect(Object.keys(identified[0])).not.toContain('visitorId');
		expect(Object.keys(anonymous[0])).not.toContain('userId');
	});

	it('an account is not consent: below the analytics tier neither lane writes', async () => {
		const { POST } = await import('../../../routes/api/analytics/journey/collect/+server');
		const batch = {
			events: [
				command('/showcases/desk', '/showcases/desk', 'bar', 'View › Toggle Explorer'),
				command('/blog', '/blog', 'palette', 'x'),
			],
		};
		// biome-ignore lint/suspicious/noExplicitAny: minimal RequestEvent stub
		await POST(makeCollectEvent(batch, { signedIn: true, consent: 'necessary' }) as any);
		expect(await db.select().from(userEvents)).toHaveLength(0);
		expect(await db.select().from(events)).toHaveLength(0);
	});

	it('drops /showcases/desk rows from a signed-out client — excluded from the anonymous lane, unclaimed by the identified one', async () => {
		const { POST } = await import('../../../routes/api/analytics/journey/collect/+server');
		const batch = { events: [command('/showcases/desk', '/showcases/desk', 'menu', 'File › Save')] };
		// biome-ignore lint/suspicious/noExplicitAny: minimal RequestEvent stub
		await POST(makeCollectEvent(batch, { signedIn: false, consent: 'analytics' }) as any);
		expect(await db.select().from(userEvents)).toHaveLength(0);
		expect(await db.select().from(events)).toHaveLength(0);
	});

	it('getCommandUsage groups the identified lane by command and door, most used first', async () => {
		const { POST } = await import('../../../routes/api/analytics/journey/collect/+server');
		const batch = {
			events: [
				command('/showcases/desk', '/showcases/desk', 'menu', 'File › Save'),
				command('/showcases/desk', '/showcases/desk', 'shortcut', 'File › Save'),
				command('/showcases/desk', '/showcases/desk', 'shortcut', 'File › Save'),
				command('/showcases/desk', '/showcases/desk', 'bar', 'View › Toggle Explorer'),
			],
		};
		// biome-ignore lint/suspicious/noExplicitAny: minimal RequestEvent stub
		await POST(makeCollectEvent(batch, { signedIn: true, consent: 'analytics' }) as any);
		const usage = await getCommandUsage(7);
		expect(usage).toEqual([
			{ command: 'File › Save', total: 3, byVia: { menu: 1, shortcut: 2 } },
			{ command: 'View › Toggle Explorer', total: 1, byVia: { bar: 1 } },
		]);
	});
});

describe('confirm endpoint — answers only at the analytics tier', () => {
	const UA = 'Mozilla/5.0 (Test) Gecko/20100101';
	const IP = '203.0.113.5';
	const SID = 's_cookie1234567890';

	function makeConfirmEvent(
		body: unknown,
		opts: { tier?: ConsentTier; sid?: string; ua?: string; referer?: string } = {},
	) {
		const tier = opts.tier ?? 'analytics';
		const jar = new Map<string, string>();
		const sid = opts.sid ?? (tier === 'analytics' ? SID : undefined);
		if (sid) jar.set('_v10r_sid', sid);
		return {
			url: new URL('https://example.com/api/analytics/journey/confirm'),
			request: new Request('https://example.com/api/analytics/journey/confirm', {
				method: 'POST',
				body: JSON.stringify(body),
				headers: {
					'content-type': 'application/json',
					'user-agent': opts.ua ?? UA,
					...(opts.referer ? { referer: opts.referer } : {}),
				},
			}),
			cookies: { get: (n: string) => jar.get(n), set: vi.fn(), delete: vi.fn() },
			getClientAddress: () => IP,
			locals: { consentTier: tier, clientIp: IP },
		};
	}

	beforeEach(async () => {
		await flushDeferred();
		await db.delete(events);
		await db.delete(sessions);
	});

	it('confirms the cookie session at analytics tier, and writes no pageview', async () => {
		const { POST } = await import('../../../routes/api/analytics/journey/confirm/+server');
		const { issueConfirmToken } = await import('./confirm-token');

		const visitorId = await deriveVisitorId(IP, UA);
		await upsertSession({ id: SID, visitorId, entryPath: '/blog', consentTier: 'analytics' });

		const event = makeConfirmEvent(
			{ token: issueConfirmToken({ ip: IP, ua: UA }) },
			{ referer: 'https://example.com/blog' },
		);
		// biome-ignore lint/suspicious/noExplicitAny: minimal RequestEvent stub
		expect((await POST(event as any)).status).toBe(204);

		const rows = await db.select().from(sessions);
		expect(rows[0].humanConfirmedAt).not.toBeNull();
		expect(await db.select().from(events)).toHaveLength(0);
	});

	it('below consent a valid token confirms nothing and writes nothing', async () => {
		const { POST } = await import('../../../routes/api/analytics/journey/confirm/+server');
		const { issueConfirmToken } = await import('./confirm-token');

		const visitorId = await deriveVisitorId(IP, UA);
		const sessionId = await deriveCookielessSessionId(visitorId);
		await upsertSession({ id: sessionId, visitorId, entryPath: '/blog' });

		const event = makeConfirmEvent(
			{ token: issueConfirmToken({ ip: IP, ua: UA }) },
			{ tier: 'necessary', referer: 'https://example.com/blog' },
		);
		// biome-ignore lint/suspicious/noExplicitAny: minimal RequestEvent stub
		expect((await POST(event as any)).status).toBe(204);
		expect(event.cookies.set).not.toHaveBeenCalled();

		const rows = await db.select().from(sessions);
		expect(rows[0].humanConfirmedAt).toBeNull();
		expect(await db.select().from(events)).toHaveLength(0);
	});

	it('a bad token is a silent 204 and writes nothing — never an oracle', async () => {
		const { POST } = await import('../../../routes/api/analytics/journey/confirm/+server');

		const visitorId = await deriveVisitorId(IP, UA);
		await upsertSession({ id: SID, visitorId, entryPath: '/blog', consentTier: 'analytics' });

		const event = makeConfirmEvent({ token: `${Date.now()}.${'0'.repeat(64)}` });
		// biome-ignore lint/suspicious/noExplicitAny: minimal RequestEvent stub
		const response = await POST(event as any);
		expect(response.status).toBe(204);

		const rows = await db.select().from(sessions);
		expect(rows[0].humanConfirmedAt).toBeNull();
	});

	it("a token issued to a DIFFERENT visitor doesn't confirm — the binding is the defense", async () => {
		const { POST } = await import('../../../routes/api/analytics/journey/confirm/+server');
		const { issueConfirmToken } = await import('./confirm-token');

		const visitorId = await deriveVisitorId(IP, UA);
		await upsertSession({ id: SID, visitorId, entryPath: '/blog', consentTier: 'analytics' });

		const farmed = issueConfirmToken({ ip: '198.51.100.7', ua: 'SomeOtherBrowser/1.0' });
		// biome-ignore lint/suspicious/noExplicitAny: minimal RequestEvent stub
		await POST(makeConfirmEvent({ token: farmed }) as any);

		const rows = await db.select().from(sessions);
		expect(rows[0].humanConfirmedAt).toBeNull();
	});

	it('a declared bot cannot confirm itself', async () => {
		const { POST } = await import('../../../routes/api/analytics/journey/confirm/+server');
		const { issueConfirmToken } = await import('./confirm-token');

		const botUa = 'Mozilla/5.0 (compatible; Googlebot/2.1)';
		const visitorId = await deriveVisitorId(IP, botUa);
		await upsertSession({ id: SID, visitorId, entryPath: '/blog', consentTier: 'analytics' });

		// biome-ignore lint/suspicious/noExplicitAny: minimal RequestEvent stub
		await POST(makeConfirmEvent({ token: issueConfirmToken({ ip: IP, ua: botUa }) }, { ua: botUa }) as any);

		const rows = await db.select().from(sessions);
		expect(rows[0].humanConfirmedAt).toBeNull();
	});

	it('journey batches confirm as redundancy — first confirmation timestamp wins', async () => {
		const { POST } = await import('../../../routes/api/analytics/journey/+server');
		const jar = new Map<string, string>([['_v10r_sid', 's_redundant123456']]);
		const event = {
			url: new URL('https://example.com/api/analytics/journey'),
			request: new Request('https://example.com/api/analytics/journey', {
				method: 'POST',
				body: JSON.stringify({
					events: [
						{
							eventId: crypto.randomUUID(),
							path: '/docs',
							referrer: null,
							occurredAt: new Date().toISOString(),
							navigationType: 'spa',
						},
					],
				}),
				headers: { 'content-type': 'application/json', 'user-agent': UA },
			}),
			cookies: { get: (n: string) => jar.get(n) },
			getClientAddress: () => IP,
			locals: { consentTier: 'analytics', clientIp: IP },
		};
		// biome-ignore lint/suspicious/noExplicitAny: minimal RequestEvent stub
		await POST(event as any);

		const rows = await db.select().from(sessions);
		expect(rows[0].humanConfirmedAt).not.toBeNull();
		const first = rows[0].humanConfirmedAt;

		// a second batch must not advance the confirmation timestamp
		await POST({
			...event,
			request: new Request('https://example.com/api/analytics/journey', {
				method: 'POST',
				body: JSON.stringify({
					events: [
						{
							eventId: crypto.randomUUID(),
							path: '/blog',
							referrer: null,
							occurredAt: new Date().toISOString(),
							navigationType: 'spa',
						},
					],
				}),
				headers: { 'content-type': 'application/json', 'user-agent': UA },
			}),
		} as unknown as Parameters<typeof POST>[0]);

		const after = await db.select().from(sessions);
		expect(after[0].humanConfirmedAt?.getTime()).toBe(first?.getTime());
	});
});

describe('landing endpoint — answers only at the analytics tier', () => {
	const UA = 'Mozilla/5.0 (Test) Gecko/20100101';
	const IP = '203.0.113.6';

	function makeLandingEvent(tier: ConsentTier) {
		const jar = new Map<string, string>();
		return {
			url: new URL('https://example.com/api/analytics/journey/landing'),
			request: new Request('https://example.com/api/analytics/journey/landing', {
				method: 'POST',
				body: JSON.stringify({ referrer: 'https://news.example.org/item?id=1' }),
				headers: { 'content-type': 'application/json', 'user-agent': UA, referer: 'https://example.com/blog' },
			}),
			cookies: { get: (n: string) => jar.get(n), set: vi.fn(), delete: vi.fn() },
			getClientAddress: () => IP,
			locals: { consentTier: tier, clientIp: IP },
		};
	}

	beforeEach(async () => {
		await flushDeferred();
		await db.delete(events);
		await db.delete(sessions);
	});

	it('below consent it writes nothing and sets no cookie', async () => {
		const { POST } = await import('../../../routes/api/analytics/journey/landing/+server');
		const event = makeLandingEvent('necessary');
		// biome-ignore lint/suspicious/noExplicitAny: minimal RequestEvent stub
		expect((await POST(event as any)).status).toBe(204);
		expect(event.cookies.set).not.toHaveBeenCalled();
		expect(await db.select().from(events)).toHaveLength(0);
		expect(await db.select().from(sessions)).toHaveLength(0);
	});

	it('at the analytics tier it writes a confirmed pageview under the session cookie', async () => {
		const { POST } = await import('../../../routes/api/analytics/journey/landing/+server');
		const event = makeLandingEvent('analytics');
		// biome-ignore lint/suspicious/noExplicitAny: minimal RequestEvent stub
		await POST(event as any);
		expect(event.cookies.set).toHaveBeenCalledWith('_v10r_sid', expect.stringMatching(/^s_/), expect.anything());
		const [session] = await db.select().from(sessions);
		expect(session.humanConfirmedAt).not.toBeNull();
		const rows = await db.select().from(events);
		expect(rows).toHaveLength(1);
		expect(rows[0]).toMatchObject({ eventType: 'pageview', path: '/blog', referrer: 'https://news.example.org' });
	});
});

describe('recordEvent', () => {
	beforeEach(async () => {
		await db.delete(events);
		await db.delete(sessions);
	});

	it('inserts event with all fields', async () => {
		await recordEvent({
			sessionId: 'sess-001',
			visitorId: 'v_abc123def4567890',
			eventType: 'pageview',
			path: '/home',
			referrer: 'https://example.com',
			consentTier: 'analytics',
		});

		const rows = await db.select().from(events);
		expect(rows).toHaveLength(1);
		expect(rows[0].path).toBe('/home');
		expect(rows[0].referrer).toBe('https://example.com');
		expect(rows[0].consentTier).toBe('analytics');
	});

	it('defaults consentTier to necessary when omitted', async () => {
		await recordEvent({
			sessionId: 'sess-002',
			visitorId: 'v_abc123def4567890',
			eventType: 'pageview',
			path: '/page',
		});

		const rows = await db.select().from(events);
		expect(rows[0].consentTier).toBe('necessary');
	});

	/**
	 * The `Referer` header carries the FULL previous URL, and the URLs people
	 * arrive from include magic-link, email-OTP, password-reset and OAuth
	 * callbacks. Storing it whole puts live credentials in a table with 60-day
	 * retention that renders into the admin live-events panel.
	 *
	 * Asserted at the write chokepoint rather than in the hook on purpose: three
	 * lanes write this column.
	 */
	describe('referrer is reduced to an origin before storage', () => {
		async function storedReferrer(referrer: string): Promise<string | null> {
			await db.delete(events);
			await recordEvent({
				sessionId: 'sess-ref',
				visitorId: 'v_abc123def4567890',
				eventType: 'pageview',
				path: '/landing',
				referrer,
			});
			const rows = await db.select().from(events);
			return rows[0].referrer;
		}

		it('strips a magic-link token out of the query string', async () => {
			const stored = await storedReferrer('https://v10r.example/api/auth/magic-link/verify?token=SECRET-TOKEN-123');
			expect(stored).toBe('https://v10r.example');
			expect(stored).not.toContain('SECRET-TOKEN-123');
			expect(stored).not.toContain('token');
		});

		it('strips an OAuth authorization code', async () => {
			const stored = await storedReferrer('https://v10r.example/api/auth/callback/google?code=4/0AX4XfWh&state=xyz');
			expect(stored).toBe('https://v10r.example');
			expect(stored).not.toContain('code=');
		});

		it('keeps the fragment out too, since it never reaches the origin', async () => {
			expect(await storedReferrer('https://ref.example/page#access_token=abc')).toBe('https://ref.example');
		});

		it('preserves scheme, host and a non-default port — the analytics value is kept', async () => {
			expect(await storedReferrer('https://news.example:8443/some/article')).toBe('https://news.example:8443');
		});

		it('drops an unparseable referrer rather than storing it raw', async () => {
			// A value we cannot reduce to an origin is exactly the one we cannot
			// vouch for; storing it raw would reopen the hole for malformed input.
			expect(await storedReferrer('not a url ?token=SECRET')).toBeNull();
		});
	});

	it('truncates an oversized path instead of failing the insert', async () => {
		// events.path carries a btree index and Postgres refuses an entry over
		// ~2704 bytes, so an unbounded path did not store badly — it threw, inside
		// a waitUntil whose .catch swallowed it.
		await recordEvent({
			sessionId: 'sess-long',
			visitorId: 'v_abc123def4567890',
			eventType: 'pageview',
			path: `/${'a'.repeat(5000)}`,
		});
		const rows = await db.select().from(events);
		expect(rows[0].path.length).toBe(512);
	});

	it('visitorId stored as hash not raw IP', async () => {
		await recordEvent({
			sessionId: 'sess-003',
			visitorId: 'v_deadbeef12345678',
			eventType: 'pageview',
			path: '/test',
		});
		const rows = await db.select().from(events);
		expect(rows[0].visitorId).toMatch(/^v_[0-9a-f]{16}$/);
	});
});

describe('upsertSession', () => {
	beforeEach(async () => {
		await db.delete(events);
		await db.delete(sessions);
	});

	it('preserves entryPath on conflict — subsequent upserts must not overwrite it', async () => {
		await upsertSession({ id: 'sess-ep', visitorId: 'v_11223344556677aa', entryPath: '/entry' });
		await upsertSession({ id: 'sess-ep', visitorId: 'v_11223344556677aa', entryPath: '/page2' });

		const rows = await db.select().from(sessions);
		expect(rows).toHaveLength(1);
		expect(rows[0].entryPath).toBe('/entry');
	});

	it('increments pageCount on each upsert', async () => {
		await upsertSession({ id: 'sess-pc', visitorId: 'v_11223344556677bb', entryPath: '/home' });
		await upsertSession({ id: 'sess-pc', visitorId: 'v_11223344556677bb', entryPath: '/home' });
		await upsertSession({ id: 'sess-pc', visitorId: 'v_11223344556677bb', entryPath: '/home' });

		const rows = await db.select().from(sessions);
		expect(rows[0].pageCount).toBe(3);
	});

	it('updates exitPath on subsequent page views', async () => {
		await upsertSession({ id: 'sess-ex', visitorId: 'v_11223344556677cc', entryPath: '/home', exitPath: '/home' });
		await upsertSession({ id: 'sess-ex', visitorId: 'v_11223344556677cc', entryPath: '/home', exitPath: '/about' });

		const rows = await db.select().from(sessions);
		expect(rows[0].exitPath).toBe('/about');
	});

	it('adds pageIncrement to an existing session — one round trip per beacon batch', async () => {
		// The SPA beacon delivers a whole batch of navigations at once. Incrementing
		// by 1 would undercount every batch; calling upsertSession per event would
		// cost a round trip per navigation.
		await upsertSession({ id: 'sess-b', visitorId: 'v_11223344556677dd', entryPath: '/home' });
		await upsertSession({
			id: 'sess-b',
			visitorId: 'v_11223344556677dd',
			entryPath: '/a',
			exitPath: '/c',
			pageIncrement: 3,
		});

		const rows = await db.select().from(sessions);
		expect(rows[0].pageCount).toBe(4);
		expect(rows[0].exitPath).toBe('/c');
		expect(rows[0].entryPath).toBe('/home');
	});

	it('seeds pageCount from pageIncrement when the session row does not exist yet', async () => {
		await upsertSession({
			id: 'sess-new',
			visitorId: 'v_11223344556677ee',
			entryPath: '/a',
			exitPath: '/b',
			pageIncrement: 2,
		});

		const rows = await db.select().from(sessions);
		expect(rows[0].pageCount).toBe(2);
	});

	it('stamps debugOwnerId permanently — a later untagged upsert never clears it', async () => {
		// Unlike paired_admin_user_id (reaped 2h after pairing), this tag is what
		// aggregates exclude on for the whole retention window. A follow-up write
		// from the same session WITHOUT the tag (e.g. after the pairing cookie
		// expired) must not launder the session back into the audience.
		const { user } = await import('#lib/server/db/schema/index.ts');
		await db.insert(user).values({ id: 'admin-dbg', name: 'Admin', email: 'dbg@example.com' }).onConflictDoNothing();

		await upsertSession({
			id: 'sess-dbg',
			visitorId: 'v_11223344556677ff',
			entryPath: '/home',
			debugOwnerId: 'admin-dbg',
		});
		await upsertSession({ id: 'sess-dbg', visitorId: 'v_11223344556677ff', entryPath: '/home', exitPath: '/blog' });

		const rows = await db.select().from(sessions);
		expect(rows[0].debugOwnerId).toBe('admin-dbg');
	});

	it('backfills device/browser when they become known mid-session, and never wipes them', async () => {
		// A visitor who lands at `necessary` tier has no device/browser (UA parsing
		// is gated on analytics consent). If they then accept, the columns must fill.
		await upsertSession({ id: 'sess-bf', visitorId: 'v_1122334455667700', entryPath: '/home', country: 'DE' });
		let rows = await db.select().from(sessions);
		expect(rows[0].device).toBeNull();
		expect(rows[0].country).toBe('DE');

		await upsertSession({
			id: 'sess-bf',
			visitorId: 'v_1122334455667700',
			entryPath: '/home',
			device: 'mobile',
			browser: 'firefox',
		});
		rows = await db.select().from(sessions);
		expect(rows[0].device).toBe('mobile');
		expect(rows[0].browser).toBe('firefox');
		// Omitting country must not clear what was already lawfully collected.
		expect(rows[0].country).toBe('DE');
	});

	it('sets endedAt so the session stops looking frozen at its first page load', async () => {
		await upsertSession({ id: 'sess-end', visitorId: 'v_11223344556677ff', entryPath: '/home' });
		let rows = await db.select().from(sessions);
		expect(rows[0].endedAt).toBeNull();

		await upsertSession({ id: 'sess-end', visitorId: 'v_11223344556677ff', entryPath: '/next' });
		rows = await db.select().from(sessions);
		// Active-session counting and session duration both read endedAt.
		expect(rows[0].endedAt).toBeInstanceOf(Date);
	});
});

describe('analyticsCleanup — retention constant', () => {
	it('keeps raw events for 60 days — GDPR Art. 5(1)(e) storage limitation', () => {
		// Pinned deliberately. Raw event rows are pseudonymous personal data (the
		// visitor hash does not make them anonymous from our own position as
		// controller), so the retention window is a compliance commitment, not a
		// tuning knob. Raising it is a decision that belongs in the LIA, not a
		// config tweak.
		expect(retentionDays('analytics-events')).toBe(60);
	});
});

describe('analyticsCleanup — functional behaviour', () => {
	beforeEach(async () => {
		await db.delete(events);
		await db.delete(sessions);
		await db.delete(consentEvents);
	});

	it('deletes events older than retention window and keeps recent ones', async () => {
		const oldDate = new Date();
		oldDate.setDate(oldDate.getDate() - (retentionDays('analytics-events') + 1));

		await db.insert(events).values({
			sessionId: 'sess-old',
			visitorId: 'v_00000000000old1a',
			eventType: 'pageview',
			path: '/old',
			consentTier: 'necessary',
			timestamp: oldDate,
		});

		await db.insert(events).values({
			sessionId: 'sess-new',
			visitorId: 'v_00000000000new1a',
			eventType: 'pageview',
			path: '/new',
			consentTier: 'necessary',
			timestamp: new Date(),
		});

		const deleted = await analyticsCleanup();
		expect(deleted).toBeGreaterThanOrEqual(1);

		const remaining = await db.select().from(events);
		expect(remaining).toHaveLength(1);
		expect(remaining[0].path).toBe('/new');
	});

	it('consent_events age out at the ~13-month Art 7(1) window — and no sooner', async () => {
		// The consent audit trail outlives the events lane on purpose (evidence of
		// the grant must survive as long as claims about it can arise), but it is
		// NOT infinite: the 'consent-events' retention rule is enforced by the same sweep.
		const beyondWindow = new Date();
		beyondWindow.setDate(beyondWindow.getDate() - (retentionDays('consent-events') + 5));
		// Older than the events lane, comfortably inside the consent window.
		const insideWindow = new Date();
		insideWindow.setDate(insideWindow.getDate() - (retentionDays('analytics-events') + 5));

		await db.insert(consentEvents).values([
			{
				visitorId: 'v_cccccccccccc0001',
				action: 'grant',
				tierBefore: null,
				tierAfter: 'analytics',
				timestamp: beyondWindow,
			},
			{
				visitorId: 'v_cccccccccccc0002',
				action: 'change',
				tierBefore: 'analytics',
				tierAfter: 'necessary',
				timestamp: insideWindow,
			},
		]);

		await analyticsCleanup();

		const remaining = await db.select().from(consentEvents);
		expect(remaining).toHaveLength(1);
		expect(remaining[0].visitorId).toBe('v_cccccccccccc0002');
	});

	it('sweeps daily_page_stats past the aggregate window — the promise the privacy page makes', async () => {
		const { dailyPageStats } = await import('#lib/server/db/schema/analytics/index.ts');

		const stale = new Date();
		stale.setDate(stale.getDate() - (retentionDays('analytics-aggregates') + 5));

		await db.insert(dailyPageStats).values([
			{ date: stale.toISOString().slice(0, 10), path: '/old', pageviews: 5, uniqueVisitors: 2 },
			{ date: new Date().toISOString().slice(0, 10), path: '/new', pageviews: 3, uniqueVisitors: 1 },
		]);

		await analyticsCleanup();

		const remaining = await db.select().from(dailyPageStats);
		expect(remaining).toHaveLength(1);
		expect(remaining[0].path).toBe('/new');
	});

	it('clears a paired session exactly when the pairing domain stops counting it as active', async () => {
		const { PAIRED_SESSION_TTL_MS, hasActivePairedSession } = await import('#lib/server/pairing/index.ts');
		await db.insert(user).values({ id: 'admin-ttl', name: 'Admin', email: 'ttl@example.com' }).onConflictDoNothing();

		const minute = 60 * 1000;
		await db.insert(sessions).values([
			{
				id: 'sess-paired-active',
				visitorId: 'v_pairedactive001',
				entryPath: '/',
				pairedAdminUserId: 'admin-ttl',
				pairedAt: new Date(Date.now() - PAIRED_SESSION_TTL_MS + minute),
			},
			{
				id: 'sess-paired-stale',
				visitorId: 'v_pairedstale0001',
				entryPath: '/',
				pairedAdminUserId: 'admin-ttl',
				pairedAt: new Date(Date.now() - PAIRED_SESSION_TTL_MS - minute),
			},
		]);

		await analyticsCleanup();

		const tags = await db
			.select({ id: sessions.id, pairedAdminUserId: sessions.pairedAdminUserId })
			.from(sessions)
			.orderBy(sessions.id);
		expect(tags).toEqual([
			{ id: 'sess-paired-active', pairedAdminUserId: 'admin-ttl' },
			{ id: 'sess-paired-stale', pairedAdminUserId: null },
		]);
		expect(await hasActivePairedSession('admin-ttl')).toBe(true);
	});
});

describe('aggregations — debug-owned traffic is not audience', () => {
	beforeEach(async () => {
		await flushDeferred();
		await db.delete(events);
		await db.delete(sessions);
	});

	it('getOverviewMetrics excludes events carrying debug_owner_id', async () => {
		const { user } = await import('#lib/server/db/schema/index.ts');
		const { getOverviewMetrics } = await import('#lib/server/db/analytics/aggregations.ts');
		await db.insert(user).values({ id: 'admin-agg', name: 'Admin', email: 'agg@example.com' }).onConflictDoNothing();

		await upsertSession({ id: 's_pub', visitorId: 'v_public01', entryPath: '/blog', humanConfirmedAt: new Date() });
		await upsertSession({ id: 's_dbg', visitorId: 'v_owner01', entryPath: '/blog', humanConfirmedAt: new Date() });
		await recordEvent({ sessionId: 's_pub', visitorId: 'v_public01', eventType: 'pageview', path: '/blog' });
		await recordEvent({
			sessionId: 's_dbg',
			visitorId: 'v_owner01',
			eventType: 'pageview',
			path: '/blog',
			debugOwnerId: 'admin-agg',
		});

		const metrics = await getOverviewMetrics(7);
		expect(metrics.totalPageviews).toBe(1);
		expect(metrics.uniqueVisitors).toBe(1);
	});

	it('getOverviewMetrics splits confirmed from unconfirmed instead of merging them', async () => {
		const { getOverviewMetrics } = await import('#lib/server/db/analytics/aggregations.ts');

		await upsertSession({ id: 's_conf', visitorId: 'v_human01', entryPath: '/blog', humanConfirmedAt: new Date() });
		// The spoofed-header crawler shape: browser-looking request, no JS ever ran.
		await upsertSession({ id: 's_unconf', visitorId: 'v_spoof01', entryPath: '/blog' });
		await recordEvent({ sessionId: 's_conf', visitorId: 'v_human01', eventType: 'pageview', path: '/blog' });
		await recordEvent({ sessionId: 's_unconf', visitorId: 'v_spoof01', eventType: 'pageview', path: '/blog' });
		await recordEvent({ sessionId: 's_unconf', visitorId: 'v_spoof01', eventType: 'pageview', path: '/docs' });

		const metrics = await getOverviewMetrics(7);
		expect(metrics.totalPageviews).toBe(1);
		expect(metrics.uniqueVisitors).toBe(1);
		expect(metrics.unconfirmedPageviews).toBe(2);
		expect(metrics.unconfirmedVisitors).toBe(1);
	});

	it('getTrafficComposition returns the three buckets with the ip_class ranking', async () => {
		const { getTrafficComposition } = await import('#lib/server/db/analytics/aggregations.ts');
		const { datacenterIpRanges } = await import('#lib/server/db/schema/analytics/index.ts');

		await db.insert(datacenterIpRanges).values([{ source: 'aws', prefix: '3.0.0.0/9' }]);
		await upsertSession({ id: 's_c1', visitorId: 'v_h1', entryPath: '/', humanConfirmedAt: new Date() });
		await upsertSession({ id: 's_u1', visitorId: 'v_b1', entryPath: '/', clientIp: '3.5.1.2' });
		await upsertSession({ id: 's_u2', visitorId: 'v_b2', entryPath: '/', clientIp: '84.150.1.2' });
		await recordEvent({ sessionId: 's_c1', visitorId: 'v_h1', eventType: 'pageview', path: '/' });
		await recordEvent({ sessionId: 's_u1', visitorId: 'v_b1', eventType: 'pageview', path: '/' });
		await recordEvent({ sessionId: 's_u2', visitorId: 'v_b2', eventType: 'pageview', path: '/' });

		const composition = await getTrafficComposition(7);
		expect(composition.confirmed).toEqual({ pageviews: 1, visitors: 1 });
		expect(composition.unconfirmed.pageviews).toBe(2);
		expect(composition.unconfirmed.visitors).toBe(2);
		expect(composition.unconfirmed.byIpClass).toEqual({ datacenter: 1, icloudRelay: 0, unclassified: 1 });
	});
});

describe('getAudienceBreakdown', () => {
	beforeEach(async () => {
		await db.delete(events);
		await db.delete(sessions);
	});

	/** Distinct visitor hashes, each with `n` CONFIRMED sessions carrying the given dimensions. */
	async function seedVisitor(
		visitorId: string,
		sessionCount: number,
		dims: { country?: string | null; device?: string | null; browser?: string | null },
	) {
		for (let i = 0; i < sessionCount; i++) {
			await db.insert(sessions).values({
				id: `${visitorId}-s${i}`,
				visitorId,
				entryPath: '/',
				country: dims.country ?? null,
				device: dims.device ?? null,
				browser: dims.browser ?? null,
				humanConfirmedAt: new Date(),
			});
		}
	}

	it('counts each visitor once regardless of how many sessions they had', async () => {
		// The whole point of the breakdown: six sessions from one person in Germany
		// is one German visitor, not six. A session-level GROUP BY gets this wrong.
		await seedVisitor('v_aaaaaaaaaaaaaaa1', 6, { country: 'DE', device: 'desktop', browser: 'firefox' });
		await seedVisitor('v_aaaaaaaaaaaaaaa2', 1, { country: 'DE', device: 'desktop', browser: 'firefox' });

		const result = await getAudienceBreakdown(30);

		expect(result.totalVisitors).toBe(2);
		const de = result.countries.find((c) => c.key === 'DE');
		expect(de?.visitors).toBe(2);
		expect(de?.sessions).toBe(7);
	});

	it('an unconfirmed session is not audience — the crawler wave stays out of the pies', async () => {
		await seedVisitor('v_aaaaaaaaaaaaaaa1', 1, { country: 'DE', device: 'desktop', browser: 'firefox' });
		// A crawler session: browser-shaped, country resolved at the edge, no JS.
		await db.insert(sessions).values({
			id: 'crawler-1',
			visitorId: 'v_crawler0000001',
			entryPath: '/',
			country: 'SG',
		});

		const result = await getAudienceBreakdown(30);
		expect(result.totalVisitors).toBe(1);
		expect(result.countries.find((c) => c.key === 'SG')).toBeUndefined();
	});

	it('classifies a visitor who consented mid-history under their real device, not unknown', async () => {
		// device/browser are NULL until the analytics tier is granted. The same
		// person therefore has NULL rows and real rows. max() skips NULLs so they
		// land in one bucket instead of being split across 'mobile' and 'unknown'.
		await db.insert(sessions).values({
			id: 'mixed-1',
			visitorId: 'v_bbbbbbbbbbbbbbb1',
			entryPath: '/',
			country: 'FR',
			device: null,
			browser: null,
			humanConfirmedAt: new Date(),
		});
		await db.insert(sessions).values({
			id: 'mixed-2',
			visitorId: 'v_bbbbbbbbbbbbbbb1',
			entryPath: '/',
			country: 'FR',
			device: 'mobile',
			browser: 'safari',
			humanConfirmedAt: new Date(),
		});

		const result = await getAudienceBreakdown(30);

		expect(result.totalVisitors).toBe(1);
		expect(result.devices).toEqual([{ key: 'mobile', visitors: 1, sessions: 2 }]);
		expect(result.classifiedVisitors).toBe(1);
	});

	it('buckets missing dimensions under the sentinels and reports coverage', async () => {
		await seedVisitor('v_ccccccccccccccc1', 1, { country: 'US', device: 'desktop', browser: 'chrome' });
		// No consent: country resolves at the edge, device/browser do not.
		await seedVisitor('v_ccccccccccccccc2', 1, { country: 'US', device: null, browser: null });
		// Off-Vercel / unplaceable address: no country either.
		await seedVisitor('v_ccccccccccccccc3', 1, { country: null, device: null, browser: null });

		const result = await getAudienceBreakdown(30);

		expect(result.totalVisitors).toBe(3);
		expect(result.locatedVisitors).toBe(2);
		expect(result.classifiedVisitors).toBe(1);
		expect(result.countries.find((c) => c.key === 'ZZ')?.visitors).toBe(1);
		expect(result.devices.find((d) => d.key === 'unknown')?.visitors).toBe(2);
	});

	it('makes every dimension sum to totalVisitors, so shares are honest percentages', async () => {
		// Each array is a partition of the same visitor set. If any dimension could
		// double-count, a "37% on mobile" claim in the dashboard would be fiction.
		await seedVisitor('v_ddddddddddddddd1', 2, { country: 'DE', device: 'desktop', browser: 'chrome' });
		await seedVisitor('v_ddddddddddddddd2', 3, { country: 'AT', device: 'mobile', browser: 'safari' });
		await seedVisitor('v_ddddddddddddddd3', 1, { country: null, device: null, browser: null });

		const result = await getAudienceBreakdown(30);
		const sum = (rows: { visitors: number }[]) => rows.reduce((a, r) => a + r.visitors, 0);

		expect(sum(result.countries)).toBe(result.totalVisitors);
		expect(sum(result.devices)).toBe(result.totalVisitors);
		expect(sum(result.browsers)).toBe(result.totalVisitors);
		expect(result.totalVisitors).toBe(3);
	});

	it('returns zeroed totals rather than throwing when there is no traffic', async () => {
		const result = await getAudienceBreakdown(30);

		expect(result.totalVisitors).toBe(0);
		expect(result.countries).toEqual([]);
		expect(result.locatedVisitors).toBe(0);
	});
});
