/**
 * Crawl regression check: what would a link-following client cost the build that was just made?
 *
 * It reads the deployment the build wrote (`.vercel/output`) in-process, routes every address
 * through its routing table (`decide` from `scripts/perf/serve-build-output.ts`) and fails when
 *
 *  - a designated static address (Atlas reader state, Explorer readings, records, repeated and
 *    reordered queries, every locale, anonymous or signed in) would run a function,
 *  - a true dynamic control stops reaching its function, or needs more than one run,
 *  - a redirect chain loops or is longer than `maxHops`,
 *  - a bounded crawl from the Atlas and Explorer files discovers a function address of a family
 *    that is not declared in `FUNCTION_ALLOWANCES`, or more of a declared family than its ceiling,
 *  - the crawl does not finish inside its depth, address, byte and time bounds (truncation is a
 *    failure, never a silent stop),
 *  - a function asks a database or any other service: every outbound `fetch` is answered by a
 *    mock with 503 and counted, so no live provider is ever called.
 *
 *   NODE_ENV=production bun run build
 *   bun run cost:crawl                     # node --experimental-strip-types scripts/cost/crawl-regression.ts
 *   bun run cost:crawl -- --seed atlas-selection-rendered   # proves the check fails on that regression
 *
 * Measured: function runs (would-be invocations), redirects and hops, bytes of files and function
 * bodies, outbound service calls made through `fetch` while a function runs.
 * Not measured, and why:
 *  - CPU time and memory: they vary per machine and run, so a ceiling on them would not be
 *    deterministic; `scripts/perf/crawl-cost.ts` reports server CPU for a live probe.
 *  - Service calls outside `fetch` (a TCP driver such as Neo4j's, a WebSocket): not intercepted.
 *  - Links a function-rendered page publishes: functions run only for the dynamic controls, never
 *    inside the crawl, so the condition space behind `?settle=` (#283) is counted at its first hop.
 *  - Form submissions: a link-following client does not submit forms, so the crawl never follows
 *    one. The addresses a GET form's submit buttons produce are counted, routed but not run, to
 *    show what a form-submitting client could still reach (#296 settles conditions this way; since
 *    #311 they submit `settle`, and a `cond` address from a link is the file).
 *  - CDN requests, caching and the platform's router beyond its documented Build Output API, and
 *    anything a browser does after the HTML (scripts, `__data.json`, beacons): see
 *    `scripts/perf/activation-probe.ts`.
 *  - The render budget's 307 under load: the check runs far below 60 renders a minute.
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { LEGAL_PAGE_HEADERS } from '../../src/lib/server/legal/legal-page-headers.ts';
import type { BuildOutputConfig, BuildOutputRoute } from '../build/carry-vercel-json.ts';
import { decide } from '../perf/serve-build-output.ts';

export type AnsweredBy = 'file' | 'function' | 'route';

export interface OutboundCall {
	service: 'database' | 'redis' | 'other';
	host: string;
}

export interface SiteAnswer {
	answeredBy: AnsweredBy;
	/** The function's route id, or the file's path under the static directory. */
	target: string | null;
	status: number;
	location: string | null;
	contentType: string;
	/** Response headers by lower-case name: the route's, and a function's own over them. */
	headers: Readonly<Record<string, string>>;
	body: string;
	bytes: number;
	serviceCalls: readonly OutboundCall[];
	/** The function's first request in this process: what it does once per instance, not per request. */
	coldStart: boolean;
	/** Lines the function wrote to the console while it answered: each one is a billed log line. */
	logLines: number;
}

export interface CrawlClient {
	name: string;
	headers: Readonly<Record<string, string>>;
}

export interface SiteRequest {
	method: 'POST' | 'PUT';
	body: string;
}

/** The deployment as the check sees it. `run: false` routes without running a function. */
export interface CrawlSite {
	answer(address: string, client: CrawlClient, run: boolean, request?: SiteRequest): Promise<SiteAnswer>;
}

export const BROWSER_CLIENT: CrawlClient = {
	name: 'browser',
	headers: {
		'user-agent':
			'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
		accept: 'text/html,application/xhtml+xml',
		'accept-language': 'en',
		'sec-fetch-mode': 'navigate',
		'sec-fetch-dest': 'document',
	},
};

export const CRAWLER_CLIENT: CrawlClient = {
	name: 'crawler',
	headers: { 'user-agent': 'Mozilla/5.0 (compatible; GPTBot/1.2; +https://openai.com/gptbot)', accept: 'text/html' },
};

export const SIGNED_IN_COOKIE = `better-auth.session_token=${'a'.repeat(32)}.${'b'.repeat(43)}%3D`;

export interface CrawlCase {
	name: string;
	address: string;
	client: CrawlClient;
	expect: 'file' | 'function';
	cookie?: string;
	/** Database calls a function case may make, instance start included; every other case makes none. */
	databaseCalls?: number;
	/** The status the final answer carries; 200 when not given. */
	status?: number;
	/** Log lines the case may write on a warm request, over the plan's limit. */
	logLines?: number;
	/** Response headers the final answer must carry. */
	headers?: Readonly<Record<string, string>>;
}

export interface CrawlLimits {
	maxAddresses: number;
	maxDepth: number;
	maxBytes: number;
	maxMillis: number;
	maxHops: number;
	maxLogLinesPerRequest: number;
}

export interface FunctionAllowance {
	max: number;
	reason: string;
}

export interface CrawlPlan {
	cases: readonly CrawlCase[];
	starts: readonly string[];
	/** Paths the crawl follows; links elsewhere are counted, not fetched. */
	scope: RegExp;
	client: CrawlClient;
	limits: CrawlLimits;
	/** Database calls a function instance may make once, on its first request, for a case that declares none. */
	coldStartDatabaseCalls: FunctionAllowance;
	/** Function address families the files may link to: `<route id>?<sorted query keys>`. */
	allowances: Readonly<Record<string, FunctionAllowance>>;
}

const LOCALES = ['', '/de', '/ru'] as const;
const RECORDS = ['agentic-architecture', 'rate-limiting', 'toasts'] as const;
const SIGNED_OUT_PAGES = ['/showcases/ai/chatbot', '/showcases/forms/advanced/draft'] as const;
const COND = 'agentic-architecture%2Fcomposes%2Fag-ui-endpoint%3Asatisfied';
const COND_SECOND = 'agentic-architecture%2Fcomposes%2Fagent-to-agent%3Aunsatisfied';

function staticCases(): CrawlCase[] {
	const cases: CrawlCase[] = [];
	const add = (name: string, address: string, extra: Partial<CrawlCase> = {}) =>
		cases.push({ name, address, client: BROWSER_CLIENT, expect: 'file', ...extra });
	for (const locale of LOCALES) {
		const atlas = `${locale}/ontology`;
		add('atlas bare', atlas);
		for (const perspective of ['strata', 'wheel', 'plate', 'constellation', 'anatomy'])
			add(`atlas perspective ${perspective}`, `${atlas}?perspective=${perspective}`);
		add('atlas selection', `${atlas}?id=rate-limiting`);
		add('atlas selection with perspective', `${atlas}?perspective=wheel&id=rate-limiting&from=strata`);
		add('atlas finder', `${atlas}?kind=pattern&maturity=proven&group=security`);
		add('atlas relationship types', `${atlas}?rel=composes&rel=requires&all=1`);
		add('atlas repeated query', `${atlas}?id=toasts&id=rate-limiting&id=toasts`);
		add('atlas reordered query', `${atlas}?group=security&id=rate-limiting&perspective=plate`);
		add('atlas remembered perspective', atlas, { cookie: 'atlas-perspective=wheel' });
		add('atlas signed in', `${atlas}?id=rate-limiting`, { cookie: SIGNED_IN_COOKIE });
		add('atlas crawler on reader state', `${atlas}?id=rate-limiting`, { client: CRAWLER_CLIENT });
		for (const record of RECORDS) {
			const page = `${locale}/ontology/${record}`;
			add('record', page);
			for (const view of ['strata', 'wheel', 'plate', 'constellation', 'anatomy', 'evidence'])
				add(`explorer reading ${view}`, `${page}?view=${view}`);
			add('explorer reading from atlas', `${page}?from=strata&view=evidence&q=rate&kind=pattern`);
			add('explorer repeated query', `${page}?view=wheel&view=plate&from=strata&from=wheel`);
			add('record signed in', page, { cookie: SIGNED_IN_COOKIE });
			add('record crawler', `${page}?view=wheel`, { client: CRAWLER_CLIENT });
		}
		const record = `${locale}/ontology/agentic-architecture`;
		add('settled condition from a link', `${record}?cond=${COND}`);
		add(
			'settled conditions from a link, with the reading and the finder',
			`${record}?from=strata&view=adoption&cond=${COND}&q=agent&cond=${COND_SECOND}`,
		);
		add('settled condition, empty', `${record}?cond=`);
		add('settled condition, data', `${record}/__data.json?cond=${COND}`);
		add('explorer docs page redirect', `${locale}/docs/pattern-library/explorer`);
		add('old privacy address', `${locale}/datenschutz`);
		add('web app manifest', `${locale}/manifest.webmanifest`, {
			headers: { 'content-type': 'application/manifest+json' },
		});
		for (const legal of ['impressum', 'privacy'])
			for (const client of [BROWSER_CLIENT, CRAWLER_CLIENT])
				add(`legal page ${legal}`, `${locale}/${legal}`, { client, headers: LEGAL_PAGE_HEADERS });
		const form = `${locale}/showcases/forms/basics/contact`;
		add('blank form', form);
		add('blank form signed in', form, { cookie: SIGNED_IN_COOKIE });
		add('blank form crawler', form, { client: CRAWLER_CLIENT });
		add('blank form, remembered language', form, { cookie: 'PARAGLIDE_LOCALE=de' });
		for (const page of SIGNED_OUT_PAGES) {
			add('signed-out page', `${locale}${page}`);
			add('signed-out page, crawler', `${locale}${page}`, { client: CRAWLER_CLIENT });
			add('signed-out page, remembered language', `${locale}${page}`, { cookie: 'PARAGLIDE_LOCALE=de' });
		}
		add('legal page signed in', `${locale}/privacy`, { cookie: SIGNED_IN_COOKIE, headers: LEGAL_PAGE_HEADERS });
	}
	return cases;
}

function dynamicCases(): CrawlCase[] {
	const cases: CrawlCase[] = [];
	const add = (name: string, address: string, extra: Partial<CrawlCase> = {}) =>
		cases.push({ name, address, client: BROWSER_CLIENT, expect: 'function', ...extra });
	for (const locale of LOCALES) {
		add('atlas search', `${locale}/ontology?q=rate`);
		add('settled condition, asked of the server', `${locale}/ontology/agentic-architecture?settle=${COND}`);
		add(
			'settled condition, as its form submits it',
			`${locale}/ontology/agentic-architecture?from=strata&view=adoption&settle=${COND}&q=agent&settle=${COND_SECOND}`,
		);
	}
	for (const locale of LOCALES) {
		add('form page data', `${locale}/showcases/forms/basics/contact/__data.json`);
		add('page that needs an account: only sign-in is rendered', `${locale}/showcases/notifications/send`, {
			databaseCalls: locale === '' ? 1 : 0,
		});
	}
	for (const page of SIGNED_OUT_PAGES) {
		add('signed-out page, data', `/de${page}/__data.json`);
		add('signed-out page, custom palette', `/ru${page}`, { cookie: 'v10r_style=%7B%22pid%22%3A%22CP_ab%22%7D' });
	}
	add('settled condition, crawler', `/ontology/agentic-architecture?settle=${COND}`, { client: CRAWLER_CLIENT });
	add('atlas search, crawler', '/ru/ontology?q=rate&id=toasts', { client: CRAWLER_CLIENT });
	add('explorer docs redirect', '/docs/pattern-library/explorer?id=rate-limiting&view=wheel');
	add('debug pairing visitor', '/de/ontology', { cookie: 'v10r_debug_owner=1' });
	add('debug pairing visitor on a legal page', '/ru/impressum', {
		cookie: 'v10r_debug_owner=1',
		headers: LEGAL_PAGE_HEADERS,
	});
	for (const locale of LOCALES) add('unknown address', `${locale}/no-such-address`, { status: 404 });
	add('unknown address, crawler', '/no-such-address', { client: CRAWLER_CLIENT, status: 404 });
	add('unknown record', '/ontology/no-such-record', { status: 404 });
	add('session cookie that does not verify, first on its instance', '/ontology?q=rate', {
		cookie: SIGNED_IN_COOKIE,
		databaseCalls: 1,
		logLines: 1,
	});
	add('session cookie that does not verify, again', '/ontology?q=rate&id=toasts', {
		cookie: SIGNED_IN_COOKIE,
		databaseCalls: 0,
	});
	for (const page of SIGNED_OUT_PAGES)
		add('signed-out page asked with a session cookie', page, { cookie: SIGNED_IN_COOKIE, databaseCalls: 0 });
	return cases;
}

export const CRAWL_PLAN: CrawlPlan = {
	cases: [...staticCases(), ...dynamicCases()],
	starts: LOCALES.map((locale) => `${locale}/ontology`),
	scope: /^(?:\/(?:de|ru))?\/(?:ontology(?:\/|$)|docs\/pattern-library\/explorer$)/,
	client: BROWSER_CLIENT,
	coldStartDatabaseCalls: {
		max: 0,
		reason:
			'an instance loads Better Auth, whose OAuth provider seeds its resources (seedResourcesOnce), on the first request that carries a session cookie or asks /api/auth/, never at its start (#377)',
	},
	limits: {
		maxAddresses: 40_000,
		maxDepth: 4,
		maxBytes: 4_000_000_000,
		maxMillis: 120_000,
		maxHops: 3,
		maxLogLinesPerRequest: 0,
	},
	allowances: {
		'/[[locale=locale]]/(public)/ontology/[id]?from&settle': {
			max: 0,
			reason: '#296: a condition is settled by a GET form, so no file links an address into the condition space (#283)',
		},
	},
};

function linkAddress(href: string, base: string): string | null {
	let url: URL;
	try {
		url = new URL(href.replaceAll('&amp;', '&'), `http://crawl.local${base}`);
	} catch {
		return null;
	}
	if (url.origin !== 'http://crawl.local') return null;
	return url.pathname + url.search;
}

const ENTITIES: Readonly<Record<string, string>> = { amp: '&', quot: '"', '#39': "'", lt: '<', gt: '>' };
const decoded = (text: string) => text.replace(/&(amp|quot|#39|lt|gt);/g, (_, entity: string) => ENTITIES[entity]);
const attribute = (tag: string, name: string) => new RegExp(`(?:^|\\s)${name}="([^"]*)"`).exec(tag)?.[1];

/** The addresses a file's GET forms submit to: one per submit button, carrying the form's other named fields. */
export function formAddresses(body: string, base: string): string[] {
	const found: string[] = [];
	for (const [, open, inner] of body.matchAll(/<form\b([^>]*)>([\s\S]*?)<\/form>/g)) {
		if ((attribute(open, 'method') ?? 'get').toLowerCase() !== 'get') continue;
		const action = linkAddress(decoded(attribute(open, 'action') ?? base), base);
		if (!action) continue;
		const fields: [string, string][] = [];
		for (const [, tag] of inner.matchAll(/<input\b([^>]*)>/g)) {
			const name = attribute(tag, 'name');
			if (name) fields.push([decoded(name), decoded(attribute(tag, 'value') ?? '')]);
		}
		for (const [, tag] of inner.matchAll(/<button\b([^>]*)>/g)) {
			if ((attribute(tag, 'type') ?? 'submit') !== 'submit') continue;
			const params = new URLSearchParams(fields);
			const name = attribute(tag, 'name');
			if (name) params.append(decoded(name), decoded(attribute(tag, 'value') ?? ''));
			const query = params.toString();
			found.push(`${action.split('?')[0]}${query ? `?${query}` : ''}`);
		}
	}
	return found;
}

export function linkedAddresses(body: string, base: string): string[] {
	const found: string[] = [];
	for (const match of body.matchAll(/<a\b[^>]*?\bhref="([^"]*)"/g)) {
		const address = linkAddress(match[1], base);
		if (address) found.push(address);
	}
	return found;
}

export function functionFamily(target: string, address: string): string {
	const query = new URL(address, 'http://crawl.local').searchParams;
	return `${target}?${[...new Set(query.keys())].sort().join('&')}`;
}

export interface CrawlCaseResult {
	name: string;
	address: string;
	client: string;
	hops: { address: string; answeredBy: AnsweredBy; status: number; target: string | null }[];
	functionRuns: number;
	bytes: number;
	serviceCalls: OutboundCall[];
	coldStarts: number;
	coldStartCalls: OutboundCall[];
	logLines: number;
	coldStartLogLines: number;
}

export interface CrawlReport {
	cases: CrawlCaseResult[];
	crawl: {
		addresses: number;
		files: number;
		parsedFiles: number;
		functionAddresses: number;
		redirects: number;
		bytes: number;
		outOfScope: number;
		external: number;
		deepest: number;
		millis: number;
		families: Record<string, { addresses: number; example: string }>;
		/** Addresses the files' GET forms submit to, never followed; how many of them a function answers. */
		forms: { addresses: number; functionAddresses: number };
		/** The paths with the most distinct addresses: where a growing address space shows first. */
		busiestPaths: { path: string; addresses: number }[];
		truncated: string | null;
	};
	failures: string[];
}

async function runCase(site: CrawlSite, plan: CrawlPlan, testCase: CrawlCase): Promise<[CrawlCaseResult, string[]]> {
	const failures: string[] = [];
	const client = testCase.cookie
		? { ...testCase.client, headers: { ...testCase.client.headers, cookie: testCase.cookie } }
		: testCase.client;
	const result: CrawlCaseResult = {
		name: testCase.name,
		address: testCase.address,
		client: client.name,
		hops: [],
		functionRuns: 0,
		bytes: 0,
		serviceCalls: [],
		coldStarts: 0,
		coldStartCalls: [],
		logLines: 0,
		coldStartLogLines: 0,
	};
	const label = `${testCase.name} (${client.name}${testCase.cookie ? ', cookie' : ''}) ${testCase.address}`;
	const visited = new Set<string>();
	let address: string | null = testCase.address;
	let final: SiteAnswer | null = null;
	while (address) {
		if (visited.has(address)) {
			failures.push(`${label}: redirect cycle back to ${address} after ${result.hops.length} hop(s)`);
			break;
		}
		if (result.hops.length > plan.limits.maxHops) {
			failures.push(`${label}: more than ${plan.limits.maxHops} redirects, last ${address}`);
			break;
		}
		visited.add(address);
		const answer = await site.answer(address, client, true);
		result.hops.push({ address, answeredBy: answer.answeredBy, status: answer.status, target: answer.target });
		result.bytes += answer.bytes;
		(answer.coldStart ? result.coldStartCalls : result.serviceCalls).push(...answer.serviceCalls);
		if (answer.answeredBy === 'function') result.functionRuns++;
		if (answer.coldStart) result.coldStarts++;
		if (answer.coldStart) result.coldStartLogLines += answer.logLines;
		else result.logLines += answer.logLines;
		final = answer;
		address =
			answer.status >= 300 && answer.status < 400 && answer.location ? linkAddress(answer.location, address) : null;
	}
	const chain = result.hops.map((hop) => `${hop.answeredBy} ${hop.status} ${hop.address}`).join(' → ');
	if (testCase.expect === 'file' && result.functionRuns > 0)
		failures.push(
			`${label}: designated static, but ran ${result.functionRuns} function(s) [${chain}]. Answer it from the file: ` +
				'list the parameter under browserQuery or files in REQUEST_STATE (src/lib/server/http/static-delivery.ts), or drop the cookie route.',
		);
	if (testCase.expect === 'function' && result.functionRuns !== 1)
		failures.push(
			`${label}: a dynamic control must run exactly one function, ran ${result.functionRuns} [${chain}]. ` +
				'If it became a file, the control no longer proves the check sees functions: pick another.',
		);
	const status = testCase.status ?? 200;
	if (final && final.status !== status && failures.length === 0)
		failures.push(`${label}: ended in ${final.status}, not ${status} [${chain}]`);
	for (const [name, value] of Object.entries(testCase.headers ?? {}))
		if (final && final.headers[name.toLowerCase()] !== value)
			failures.push(
				`${label}: answered ${name}: ${final.headers[name.toLowerCase()] ?? '(none)'}, expected ${value} [${chain}]`,
			);
	const database = [
		...result.serviceCalls,
		...(testCase.databaseCalls === undefined ? [] : result.coldStartCalls),
	].filter((call) => call.service === 'database').length;
	if (database > (testCase.databaseCalls ?? 0))
		failures.push(`${label}: ${database} database call(s), allowed ${testCase.databaseCalls ?? 0}`);
	const logLinesAllowed = plan.limits.maxLogLinesPerRequest + (testCase.logLines ?? 0);
	if (result.logLines > logLinesAllowed)
		failures.push(
			`${label}: wrote ${result.logLines} log line(s) on a warm request, allowed ${logLinesAllowed}: a line per request is billed and multiplies under a crawl`,
		);
	const others = result.serviceCalls.filter((call) => call.service === 'other');
	if (others.length > 0)
		failures.push(
			`${label}: called ${[...new Set(others.map((call) => call.host))].join(', ')}: an outbound call on a public page answer`,
		);
	return [result, failures];
}

async function crawl(site: CrawlSite, plan: CrawlPlan): Promise<[CrawlReport['crawl'], string[]]> {
	const { limits } = plan;
	const startedAt = performance.now();
	const seen = new Set<string>(plan.starts);
	const parsed = new Set<string>();
	const submitted = new Set<string>();
	let frontier = [...plan.starts];
	const report: CrawlReport['crawl'] = {
		addresses: 0,
		files: 0,
		parsedFiles: 0,
		functionAddresses: 0,
		redirects: 0,
		bytes: 0,
		outOfScope: 0,
		external: 0,
		deepest: 0,
		millis: 0,
		families: {},
		forms: { addresses: 0, functionAddresses: 0 },
		busiestPaths: [],
		truncated: null,
	};
	const perPath = new Map<string, number>();
	const truncate = (why: string, depth: number, queued: number) => {
		report.truncated = `${why} at depth ${depth} with ${queued} address(es) still queued`;
	};
	for (let depth = 0; frontier.length > 0; depth++) {
		if (depth > limits.maxDepth) {
			truncate(`maxDepth ${limits.maxDepth} passed`, depth, frontier.length);
			break;
		}
		report.deepest = depth;
		const next: string[] = [];
		const enqueue = (address: string) => {
			const path = address.split('?')[0];
			if (!plan.scope.test(path)) {
				report.outOfScope++;
				return;
			}
			if (seen.has(address)) return;
			seen.add(address);
			next.push(address);
		};
		for (const [index, address] of frontier.entries()) {
			if (report.addresses >= limits.maxAddresses) {
				truncate(`maxAddresses ${limits.maxAddresses} reached`, depth, frontier.length - index + next.length);
				break;
			}
			if (report.bytes >= limits.maxBytes) {
				truncate(`maxBytes ${limits.maxBytes} reached`, depth, frontier.length - index + next.length);
				break;
			}
			if (performance.now() - startedAt > limits.maxMillis) {
				truncate(`maxMillis ${limits.maxMillis} passed`, depth, frontier.length - index + next.length);
				break;
			}
			report.addresses++;
			const path = address.split('?')[0];
			perPath.set(path, (perPath.get(path) ?? 0) + 1);
			const answer = await site.answer(address, plan.client, false);
			if (answer.answeredBy === 'function') {
				report.functionAddresses++;
				const family = functionFamily(answer.target ?? '?', address);
				const entry = report.families[family] ?? { addresses: 0, example: address };
				entry.addresses++;
				report.families[family] = entry;
				continue;
			}
			report.bytes += answer.bytes;
			if (answer.status >= 300 && answer.status < 400) {
				report.redirects++;
				const target = answer.location ? linkAddress(answer.location, address) : null;
				if (target) enqueue(target);
				continue;
			}
			if (answer.answeredBy !== 'file') continue;
			report.files++;
			if (!answer.target || parsed.has(answer.target) || !answer.contentType.includes('html')) continue;
			parsed.add(answer.target);
			report.parsedFiles++;
			for (const match of answer.body.matchAll(/<a\b[^>]*?\bhref="([^"]*)"/g))
				if (!linkAddress(match[1], address) && /^(?:https?:)?\/\//.test(match[1])) report.external++;
			for (const link of linkedAddresses(answer.body, address)) enqueue(link);
			for (const form of formAddresses(answer.body, address)) {
				if (submitted.has(form)) continue;
				submitted.add(form);
				report.forms.addresses++;
				if ((await site.answer(form, plan.client, false)).answeredBy === 'function') report.forms.functionAddresses++;
			}
		}
		if (report.truncated) break;
		frontier = next;
	}
	report.millis = Math.round(performance.now() - startedAt);
	report.busiestPaths = [...perPath]
		.sort((a, b) => b[1] - a[1])
		.slice(0, 5)
		.map(([path, addresses]) => ({ path, addresses }));
	const failures: string[] = [];
	if (report.truncated)
		failures.push(
			`crawl truncated: ${report.truncated}. The reachable address space grew past the bound: ` +
				`look for a link that adds a new query value on every page (busiest: ${report.busiestPaths
					.map(({ path, addresses }) => `${path} ${addresses}`)
					.join(', ')}), or raise the bound only with a reason.`,
		);
	for (const [family, { addresses, example }] of Object.entries(report.families)) {
		const allowance = plan.allowances[family];
		if (!allowance)
			failures.push(
				`crawl: ${addresses} link(s) into undeclared function family ${family} (e.g. ${example}). ` +
					'A file now links into rendered space: make that state a browserQuery, or declare the family with a ceiling and a reason.',
			);
		else if (addresses > allowance.max)
			failures.push(
				`crawl: ${addresses} link(s) into ${family}, ceiling ${allowance.max} (${allowance.reason}), e.g. ${example}`,
			);
	}
	return [report, failures];
}

export async function checkCrawl(site: CrawlSite, plan: CrawlPlan = CRAWL_PLAN): Promise<CrawlReport> {
	const failures: string[] = [];
	const cases: CrawlCaseResult[] = [];
	for (const testCase of plan.cases) {
		const [result, caseFailures] = await runCase(site, plan, testCase);
		cases.push(result);
		failures.push(...caseFailures);
	}
	const coldStartDatabase = cases.reduce(
		(total, result, index) =>
			plan.cases[index].databaseCalls === undefined
				? total + result.coldStartCalls.filter((call) => call.service === 'database').length
				: total,
		0,
	);
	const coldStarts = cases.reduce((total, result) => total + result.coldStarts, 0);
	const { max, reason } = plan.coldStartDatabaseCalls;
	if (coldStartDatabase > max * coldStarts)
		failures.push(
			`cold start: ${coldStartDatabase} database call(s) over ${coldStarts} instance start(s), allowed ${max} each (${reason})`,
		);
	for (const result of cases)
		for (const call of result.coldStartCalls.filter((call) => call.service === 'other'))
			failures.push(`cold start of ${result.address}: called ${call.host}`);
	const [crawled, crawlFailures] = await crawl(site, plan);
	failures.push(...crawlFailures);
	return { cases, crawl: crawled, failures };
}

export function formatCrawlReport(report: CrawlReport): string {
	const sum = (pick: (result: CrawlCaseResult) => number) =>
		report.cases.reduce((total, result) => total + pick(result), 0);
	const files = report.cases.filter((result) => result.functionRuns === 0).length;
	const calls: Record<string, number> = {};
	for (const result of report.cases)
		for (const call of result.serviceCalls) calls[call.service] = (calls[call.service] ?? 0) + 1;
	const coldCalls: Record<string, number> = {};
	for (const result of report.cases)
		for (const call of result.coldStartCalls) coldCalls[call.service] = (coldCalls[call.service] ?? 0) + 1;
	const { crawl: crawled } = report;
	const lines = [
		`cases: ${report.cases.length} (${files} answered without a function), function runs ${sum((result) => result.functionRuns)}, ` +
			`redirects ${sum((result) => result.hops.length - 1)}, bytes ${sum((result) => result.bytes)}, ` +
			`mocked service calls per request ${JSON.stringify(calls)}`,
		`log lines: ${sum((result) => result.logLines)} on warm requests, ${sum((result) => result.coldStartLogLines)} on cold starts`,
		`cold starts: ${sum((result) => result.coldStarts)} instance(s), mocked service calls ${JSON.stringify(coldCalls)}`,
		`crawl: ${crawled.addresses} addresses to depth ${crawled.deepest}, ${crawled.files} file answers (${crawled.parsedFiles} distinct files read), ` +
			`${crawled.functionAddresses} function addresses, ${crawled.redirects} redirects, ${crawled.bytes} bytes, ` +
			`${crawled.outOfScope} out-of-scope and ${crawled.external} external links not fetched, ${crawled.millis} ms` +
			(crawled.truncated ? `, TRUNCATED: ${crawled.truncated}` : ', exhausted'),
		`forms: ${crawled.forms.addresses} GET-form addresses in the files read (${crawled.forms.functionAddresses} answered by a function), not followed`,
		...Object.entries(crawled.families).map(
			([family, { addresses, example }]) => `  function family ${family}: ${addresses} (e.g. ${example})`,
		),
	];
	if (report.failures.length > 0)
		lines.push(`FAILED (${report.failures.length}):`, ...report.failures.map((f) => `  - ${f}`));
	else lines.push('passed');
	return lines.join('\n');
}

function serviceOf(url: URL): OutboundCall['service'] {
	const { host } = url;
	const configured = (name: string) => {
		try {
			return process.env[name] ? new URL(process.env[name] as string).host : null;
		} catch {
			return null;
		}
	};
	if (/neon\.tech$/.test(host) || url.pathname === '/sql' || host === configured('DATABASE_URL')) return 'database';
	if (/upstash\.io$/.test(host) || host === configured('UPSTASH_REDIS_REST_URL')) return 'redis';
	return 'other';
}

/** An empty but successful Upstash REST answer, so a page's Redis use stays observable after its first call. */
function redisAnswer(url: URL, body: unknown): Response {
	if (!/\/(?:pipeline|multi-exec)$/.test(url.pathname)) return Response.json({ result: null });
	let commands = 1;
	try {
		commands = (JSON.parse(String(body)) as unknown[]).length;
	} catch {}
	return Response.json(Array.from({ length: commands }, () => ({ result: null })));
}

export type CrawlSeed =
	| 'atlas-selection-rendered'
	| 'explorer-reading-rendered'
	| 'redirect-cycle'
	| 'link-explosion'
	| 'condition-links';

export const CRAWL_SEEDS: Readonly<Record<CrawlSeed, string>> = {
	'atlas-selection-rendered': 'the Atlas renders ?id= again (the state before #277)',
	'explorer-reading-rendered': 'an Explorer reading (?view=) is rendered instead of read from the file',
	'redirect-cycle': '/de/ontology and /de/ontology/ redirect to each other',
	'link-explosion': 'every record file links to 100 searches of itself (?q=0 … ?q=99)',
	'condition-links':
		'record files link every condition setting again instead of submitting a form (the state before #296)',
};

function seededRoutes(seed: CrawlSeed): BuildOutputRoute[] {
	const atlas = '/[[locale=locale]]/(public)/ontology';
	if (seed === 'atlas-selection-rendered')
		return [{ src: '^(?:/(?:de|ru))?/ontology/?$', has: [{ type: 'query', key: 'id' }], dest: atlas }];
	if (seed === 'explorer-reading-rendered')
		return [
			{ src: '^(?:/(?:de|ru))?/ontology/([^/]+?)/?$', has: [{ type: 'query', key: 'view' }], dest: `${atlas}/[id]` },
		];
	if (seed === 'redirect-cycle')
		return [
			{ src: '^/de/ontology$', status: 308, headers: { Location: '/de/ontology/' } },
			{ src: '^/de/ontology/$', status: 308, headers: { Location: '/de/ontology' } },
		];
	return [];
}

/** Answers an outbound call in place of the service it was meant for. */
export type ServiceAnswer = (call: OutboundCall, request: Request) => Promise<Response>;

/**
 * The build in `outputDir`, routed by its own table; functions run in this process with `fetch`
 * mocked, or answered by `services` when a caller brings local ones. `routed` changes the table first.
 */
export function buildOutputSite(
	outputDir = resolve('.vercel/output'),
	seed?: CrawlSeed,
	services?: ServiceAnswer,
	routed: (config: BuildOutputConfig) => BuildOutputConfig = (config) => config,
): CrawlSite {
	const staticDir = join(outputDir, 'static');
	const functionsDir = join(outputDir, 'functions');
	const config = routed(JSON.parse(readFileSync(join(outputDir, 'config.json'), 'utf-8')) as BuildOutputConfig);
	if (seed) config.routes = [...seededRoutes(seed), ...(config.routes ?? [])];
	const servedAt = new Map(Object.entries(config.overrides ?? {}).map(([file, { path }]) => [`/${path}`, file]));
	const fileAt = (path: string): string | null => {
		const bare = path.length > 1 ? path.replace(/\/$/, '') : path;
		const overridden = servedAt.get(bare);
		if (overridden) return overridden;
		const candidate = join(staticDir, bare);
		if (!candidate.startsWith(staticDir)) return null;
		return existsSync(candidate) && statSync(candidate).isFile() ? bare.slice(1) : null;
	};
	const functionAt = (path: string) => existsSync(join(functionsDir, `${path}.func`));
	const handlers = new Map<string, { fetch: (request: Request) => Promise<Response> }>();
	const fileBodies = new Map<string, string>();
	const callsOfRequest = new AsyncLocalStorage<OutboundCall[]>();
	const mocked: typeof fetch = async (input, init) => {
		const url = new URL(input instanceof Request ? input.url : String(input));
		const service = serviceOf(url);
		callsOfRequest.getStore()?.push({ service, host: url.host });
		if (services) return services({ service, host: url.host }, new Request(input, init));
		if (service === 'redis') return redisAnswer(url, init?.body);
		return new Response('mocked: the crawl regression check calls no live provider', { status: 503 });
	};
	let fetchMocked = false;

	const quiet = !process.argv.includes('--verbose');
	async function runFunction(path: string, request: Request): Promise<[Response, boolean, number]> {
		if (!fetchMocked) {
			globalThis.fetch = mocked;
			fetchMocked = true;
		}
		const dir = join(functionsDir, `${path}.func`);
		const file = join(dir, JSON.parse(readFileSync(join(dir, '.vc-config.json'), 'utf-8')).handler as string);
		const loaded = handlers.get(file);
		const handler = loaded ?? ((await import(file)).default as { fetch: (request: Request) => Promise<Response> });
		handlers.set(file, handler);
		let logLines = 0;
		const methods = ['log', 'info', 'warn', 'error', 'debug'] as const;
		const saved = methods.map((method) => console[method]);
		for (const [index, method] of methods.entries())
			console[method] = (...args: unknown[]) => {
				logLines++;
				if (!quiet) saved[index](...args);
			};
		try {
			const response = await handler.fetch(request);
			await response.clone().arrayBuffer();
			return [response, !loaded, logLines];
		} finally {
			for (const [index, method] of methods.entries()) console[method] = saved[index];
		}
	}

	return {
		async answer(address, client, run, request) {
			const url = new URL(address, 'http://localhost');
			const headers = new Headers({ 'x-forwarded-for': '127.0.0.1', ...client.headers, 'x-forwarded-proto': 'https' });
			const decision = decide(
				config,
				{ method: request?.method ?? 'GET', path: url.pathname, query: url.searchParams, headers },
				fileAt,
				functionAt,
			);
			const location = (decision.headers.Location ?? decision.headers.location ?? null) as string | null;
			const routeHeaders = Object.fromEntries(
				Object.entries(decision.headers).map(([name, value]) => [name.toLowerCase(), value]),
			);
			if (decision.answeredBy === 'file' && decision.target) {
				let body = fileBodies.get(decision.target);
				if (body === undefined) {
					body = readFileSync(join(staticDir, decision.target), 'utf-8');
					fileBodies.set(decision.target, body);
				}
				if (seed === 'link-explosion' && /^(?:(?:de|ru)\/)?ontology\/[^/_]+\.html$/.test(decision.target))
					body += Array.from({ length: 100 }, (_, n) => `<a href="${url.pathname}?q=${n}">${n}</a>`).join('');
				if (seed === 'condition-links' && /^(?:(?:de|ru)\/)?ontology\/[^/_]+\.html$/.test(decision.target))
					body += formAddresses(body, url.pathname)
						.map((address) => `<a rel="nofollow" href="${address.replaceAll('&', '&amp;')}">c</a>`)
						.join('');
				const contentType = decision.target.endsWith('.html') ? 'text/html' : 'application/octet-stream';
				return {
					answeredBy: 'file',
					target: decision.target,
					status: 200,
					location: null,
					contentType,
					headers: { 'content-type': contentType, ...routeHeaders },
					body,
					bytes: Buffer.byteLength(body),
					serviceCalls: [],
					coldStart: false,
					logLines: 0,
				};
			}
			if (decision.answeredBy === 'function' && decision.target && run) {
				const calls: OutboundCall[] = [];
				const [response, coldStart, logLines] = await callsOfRequest.run(calls, () =>
					runFunction(decision.target as string, new Request(url.href, { headers, ...request })),
				);
				const body = await response.text();
				const cookies = response.headers.getSetCookie();
				return {
					answeredBy: 'function',
					target: decision.target,
					status: response.status,
					location: response.headers.get('location'),
					contentType: response.headers.get('content-type') ?? '',
					headers: {
						...routeHeaders,
						...Object.fromEntries(response.headers),
						...(cookies.length > 0 && { 'set-cookie': cookies.join(', ') }),
					},
					body,
					bytes: Buffer.byteLength(body),
					serviceCalls: calls,
					coldStart,
					logLines,
				};
			}
			return {
				answeredBy: decision.answeredBy,
				target: decision.target,
				status: decision.status,
				location,
				contentType: '',
				headers: routeHeaders,
				body: '',
				bytes: 0,
				serviceCalls: [],
				coldStart: false,
				logLines: 0,
			};
		},
	};
}

/** Placeholder values for what a function asserts at start; never a secret, never a live address. */
export function placeholderEnvironment(): void {
	const path = resolve('.env.placeholder');
	if (existsSync(path))
		for (const line of readFileSync(path, 'utf-8').split('\n')) {
			const match = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
			if (match && process.env[match[1]] === undefined) process.env[match[1]] = match[2].replace(/^"|"$/g, '');
		}
	process.env.VERCEL = '1';
	process.env.VERCEL_ENV = 'production';
	process.env.BOT_DETECTION_MODE ??= 'live';
	process.env.UPSTASH_REDIS_REST_URL = 'https://crawl-regression.upstash.io';
	process.env.UPSTASH_REDIS_REST_TOKEN = 'mocked';
}

if (process.argv[1]?.endsWith('crawl-regression.ts')) {
	const at = process.argv.indexOf('--seed');
	const seed = at === -1 ? undefined : (process.argv[at + 1] as CrawlSeed);
	if (seed && !(seed in CRAWL_SEEDS)) {
		console.error(`unknown seed ${seed}; one of: ${Object.keys(CRAWL_SEEDS).join(', ')}`);
		process.exit(2);
	}
	if (!existsSync(resolve('.vercel/output/config.json'))) {
		console.error('crawl-regression: no build output; run `NODE_ENV=production bun run build` first');
		process.exit(2);
	}
	placeholderEnvironment();
	if (seed) console.log(`seeded regression: ${seed}: ${CRAWL_SEEDS[seed]}`);
	const report = await checkCrawl(buildOutputSite(resolve('.vercel/output'), seed));
	if (process.argv.includes('--json')) console.log(JSON.stringify(report, null, 1));
	console.log(formatCrawlReport(report));
	process.exit(report.failures.length > 0 ? 1 : 0);
}
