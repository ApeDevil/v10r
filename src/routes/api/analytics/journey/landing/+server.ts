/**
 * Landing ping ingest: the pageview of a page the CDN served as a file, which ran no hook
 * (#lib/server/http/static-delivery.ts). Because a script sent it, the session is confirmed in the
 * same step; a file read without scripting is not counted at all.
 *
 * Answers only at the `analytics` tier, as the client sends only there (`landing-ping.ts`). Which
 * page loaded is read from the `Referer` header; the route is matched from that path here.
 *
 * Nested under `/api/analytics/journey` so it inherits that prefix's CSRF exemption (sendBeacon
 * cannot set headers) and its Origin-check contract. Every refusal is a silent 204.
 */
import * as v from 'valibot';
import { isBot, isExcludedPath } from '#lib/analytics/collect-policy.ts';
import { normalizeIpKey } from '#lib/server/abuse/index.ts';
import { recordAnonymousPageview } from '#lib/server/analytics/anonymous-pageview.ts';
import { SESSION_COOKIE, SESSION_TIMEOUT_MS } from '#lib/server/analytics/config.ts';
import { hasConsent } from '#lib/server/analytics/consent.ts';
import { classifyUserAgent, geoFromHeaders } from '#lib/server/analytics/enrich.ts';
import { templateRoute } from '#lib/server/analytics/event-schema.ts';
import { landedPath } from '#lib/server/analytics/landed-path.ts';
import { MAX_BEACON_BODY_BYTES, payloadTooLargeResponse, readJsonBounded } from '#lib/server/http/body.ts';
import { PUBLIC_ROUTE_PREFIX } from '#lib/server/http/crawlable-address.ts';
import { createLimiter, rateLimitResponse } from '#lib/server/http/rate-limit.ts';
import { apiError, apiNoContent } from '#lib/server/http/response.ts';
import { dev } from '$app/env';
import { ANALYTICS_DEV_TRACKING } from '$app/env/private';
import { match } from '$app/paths';
import type { RequestHandler } from './$types';

const LandingBody = v.object({
	referrer: v.optional(v.pipe(v.string(), v.maxLength(2048))),
});

/** Matches the bound enforced at the write chokepoint (db/analytics/mutations.ts). */
const MAX_TRACKED_PATH_CHARS = 512;

/** One ping per document load, like the confirm ping. */
const limiter = createLimiter('rl:analytics:landing', 30, '1 m');

export const POST: RequestHandler = async ({ request, cookies, getClientAddress, locals, url }) => {
	// Same dev gate as the other collectors: one database for every environment.
	if (dev && ANALYTICS_DEV_TRACKING !== 'true') return apiNoContent();

	const origin = request.headers.get('origin');
	if (origin && origin !== url.origin) return apiError(403, 'forbidden', 'Cross-origin beacon rejected');
	if (!hasConsent(locals.consentTier, 'analytics')) return apiNoContent();

	const ua = request.headers.get('user-agent') ?? '';
	if (isBot(ua)) return apiNoContent();

	const path = landedPath(request.headers.get('referer'), url.origin);
	if (!path || path.length > MAX_TRACKED_PATH_CHARS || isExcludedPath(path)) return apiNoContent();

	const ip = locals.clientIp ?? getClientAddress();
	const { success, reset } = await limiter.limit(`ip:${normalizeIpKey(ip) ?? ip}`);
	if (!success) return rateLimitResponse(reset);

	const read = await readJsonBounded(request, MAX_BEACON_BODY_BYTES);
	if (!read.ok) {
		if (read.reason === 'too_large') return payloadTooLargeResponse(MAX_BEACON_BODY_BYTES);
		return apiNoContent();
	}
	const parsed = v.safeParse(LandingBody, read.value);
	if (!parsed.success) return apiNoContent();

	// Only a public page is delivered as a file; a path that is no such page wrote nothing before
	// (the hook's miss gate) and writes nothing here.
	const route = await match(path);
	if (!route?.id.startsWith(PUBLIC_ROUTE_PREFIX)) return apiNoContent();

	const sessionCookie = cookies.get(SESSION_COOKIE);
	const sessionId = sessionCookie ?? `s_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
	if (!sessionCookie) {
		cookies.set(SESSION_COOKIE, sessionId, {
			path: '/',
			httpOnly: true,
			secure: true,
			sameSite: 'lax',
			maxAge: SESSION_TIMEOUT_MS / 1000,
		});
	}
	const { device, browser } = classifyUserAgent(ua);

	await recordAnonymousPageview({
		ip,
		ua,
		path,
		route: templateRoute(route.id),
		consentTier: locals.consentTier,
		referrer: parsed.output.referrer || undefined,
		country: geoFromHeaders(request.headers),
		device,
		browser,
		sessionId,
		debugOwnerId: locals.debugOwnerId ?? null,
		confirmed: true,
	}).catch(() => null);

	return apiNoContent();
};
