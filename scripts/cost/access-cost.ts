/**
 * Access cost check: what an anonymous visitor may make the build that was just made do.
 *
 *   NODE_ENV=production bun run build
 *   bun run cost:access                                  # node --experimental-strip-types scripts/cost/access-cost.ts
 *   bun run cost:access -- --seed refused-token-reads-database   # a seeded regression must fail
 *
 * Ordinary browsing is every address the sitemap publishes or a home page links to, asked by a
 * browser and by a crawler, in every locale; the link into sign-in is an access case, not browsing. Each one is a file, or its route is declared in `DYNAMIC_PUBLIC_ROUTES`
 * (`static-delivery.ts`) and its service work is at most what `ANONYMOUS_SERVICE_WORK` declares;
 * a route that is not listed there may call nothing. The bounded exceptions (sign-in, consent,
 * protocol discovery, security answers, refused credentials, keep-alive) are `ACCESS_CASES`, each
 * with its status and its ceilings.
 *
 * Functions run in this process through `buildOutputSite` of the crawl check: every outbound
 * `fetch` is counted and answered by a mock, so no provider is called. The database mock answers
 * 503, so a database count is the statements sent before the first failure: a lower bound that
 * still separates "none" from "some". Calls outside `fetch` (the Neo4j driver) are not seen.
 * Dollars are modeled from `daily-rates.json`, as in `cost:daily`.
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
	BROWSER_CLIENT,
	buildOutputSite,
	CRAWLER_CLIENT,
	type CrawlClient,
	type CrawlSite,
	linkedAddresses,
	placeholderEnvironment,
	type SiteAnswer,
	type SiteRequest,
} from './crawl-regression.ts';
import { dayCost } from './daily-cost.ts';
import rates from './daily-rates.json' with { type: 'json' };

export interface ServiceWork {
	database: number;
	redis: number;
	other: number;
}

export interface DeclaredWork extends Partial<ServiceWork> {
	reason: string;
}

export type AccessGroup = 'sign-in' | 'consent' | 'protocol discovery' | 'security' | 'rejection' | 'keep-alive';

export interface AccessCase extends DeclaredWork {
	group: AccessGroup;
	name: string;
	address: string;
	client: CrawlClient;
	request?: SiteRequest;
	status: number;
}

export interface AccessPlan {
	clients: readonly CrawlClient[];
	dynamicRoutes: Readonly<Record<string, string>>;
	serviceWork: Readonly<Record<string, DeclaredWork>>;
	undeclared: Readonly<Record<string, DeclaredWork>>;
	crawlerBatches: { redis: number; reason: string };
	signInEntry: RegExp;
	cases: readonly AccessCase[];
	settleMillis: number;
}

const NO_WORK: ServiceWork = { database: 0, redis: 0, other: 0 };
const PUBLIC_PAGES = '/[[locale=locale]]/(public)';
const MAX_REDIRECTS = 3;
const LOCALE_PREFIX = /^\/(?:de|ru)(?=\/|$)/;

const LIVE_READ = 'a live showcase reads what the database holds now; the render budget bounds it per instance';
const CACHE_READ = 'the cache showcase reads its Redis keys on load';

export const ANONYMOUS_SERVICE_WORK: Readonly<Record<string, DeclaredWork>> = {
	'/blog/*': {
		database: 2,
		reason: 'the blog is read from the database on each view (RE-01 row 1, owner decision open)',
	},
	'/showcases/analytics/funnels': { database: 1, reason: LIVE_READ },
	'/showcases/analytics/journeys': { database: 4, reason: LIVE_READ },
	'/showcases/analytics/overview': { database: 5, reason: LIVE_READ },
	'/showcases/analytics/privacy': { database: 2, reason: LIVE_READ },
	'/showcases/cycle/*': { database: 1, reason: LIVE_READ },
	'/showcases/db/cache/connection': { redis: 2, reason: CACHE_READ },
	'/showcases/db/cache/ephemeral': { redis: 2, reason: CACHE_READ },
	'/showcases/db/cache/patterns': { redis: 2, reason: CACHE_READ },
	'/showcases/db/relational/connection': { database: 1, reason: LIVE_READ },
	'/showcases/db/relational/mutability': { database: 6, reason: LIVE_READ },
	'/showcases/db/relational/types': { database: 7, reason: LIVE_READ },
	'/showcases/jobs': { database: 1, reason: LIVE_READ },
	'/showcases/privacy/retention': { database: 2, reason: LIVE_READ },
	'/showcases/workers': { database: 1, reason: LIVE_READ },
};

export const UNDECLARED_FUNCTIONS: Readonly<Record<string, DeclaredWork>> = {
	'/sitemap-blog.xml': { database: 1, reason: 'the blog sitemap lists what is published now (one query)' },
};

export const CRAWLER_BATCHES = {
	redis: 4,
	reason:
		'an instance holds declared-crawler hits on functions and writes them to its Redis list in batches (bot-hit-buffer.ts)',
};

const json = { 'content-type': 'application/json' };
const SCRIPT_CLIENT: CrawlClient = {
	name: 'page script',
	headers: {
		'user-agent': BROWSER_CLIENT.headers['user-agent'],
		accept: 'application/json',
		'sec-fetch-mode': 'cors',
		'sec-fetch-dest': 'empty',
		origin: 'http://localhost',
		'x-requested-with': 'fetch',
	},
};
const MCP_HOST: CrawlClient = {
	name: 'MCP host',
	headers: { 'user-agent': 'mcp-host/1.0', accept: 'application/json, text/event-stream', ...json },
};
const SCANNER: CrawlClient = { name: 'scanner', headers: { 'user-agent': 'python-requests/2.31.0', accept: '*/*' } };

const withHeaders = (client: CrawlClient, headers: Record<string, string>): CrawlClient => ({
	name: client.name,
	headers: { ...client.headers, ...headers },
});
const post = (body: unknown): SiteRequest => ({
	method: 'POST',
	body: typeof body === 'string' ? body : JSON.stringify(body),
});
const rpc = (method: string, params?: unknown) => post({ jsonrpc: '2.0', id: 1, method, params });
const INITIALIZE = rpc('initialize', {
	protocolVersion: '2025-06-18',
	capabilities: {},
	clientInfo: { name: 'access-cost', version: '1' },
});

const ONE_LIMITER = 'one address limiter command, before anything else';

export const ACCESS_CASES: readonly AccessCase[] = [
	{
		group: 'sign-in',
		name: 'sign-in page',
		address: '/auth/login',
		client: BROWSER_CLIENT,
		status: 200,
		reason: 'rendered, no service',
	},
	{
		group: 'sign-in',
		name: 'session question without a session',
		address: '/api/auth/get-session',
		client: SCRIPT_CLIENT,
		status: 200,
		redis: 1,
		reason: ONE_LIMITER,
	},
	{
		group: 'sign-in',
		name: 'captcha challenge',
		address: '/api/captcha/challenge',
		client: SCRIPT_CLIENT,
		status: 200,
		redis: 1,
		reason: ONE_LIMITER,
	},
	{
		group: 'sign-in',
		name: 'magic link without a solved captcha',
		address: '/api/auth/sign-in/magic-link',
		client: withHeaders(SCRIPT_CLIENT, json),
		request: post({ email: 'a@example.com' }),
		status: 400,
		reason: 'refused before the limiter, the database and the mail provider',
	},
	{
		group: 'sign-in',
		name: 'account page without a session',
		address: '/account/overview',
		client: BROWSER_CLIENT,
		status: 303,
		reason: 'sent to sign-in with no lookup',
	},
	{
		group: 'sign-in',
		name: 'account shell without a session',
		address: '/api/account/shell?locale=en',
		client: SCRIPT_CLIENT,
		status: 401,
		reason: 'no cookie, no lookup',
	},
	{
		group: 'consent',
		name: 'consent choice',
		address: '/api/consent?/set',
		client: withHeaders(SCRIPT_CLIENT, { 'content-type': 'application/x-www-form-urlencoded' }),
		request: post('tier=necessary'),
		status: 200,
		database: 1,
		redis: 1,
		reason: 'the one function of a browsing journey: a limiter command and the deferred consent record',
	},
	{
		group: 'consent',
		name: 'journey beacon without analytics consent',
		address: '/api/analytics/journey/landing',
		client: withHeaders(SCRIPT_CLIENT, { 'content-type': 'text/plain', referer: 'http://localhost/' }),
		request: post('{}'),
		status: 204,
		reason: 'dropped without a write',
	},
	{
		group: 'protocol discovery',
		name: 'authorization server metadata',
		address: '/.well-known/oauth-authorization-server/api/auth',
		client: MCP_HOST,
		status: 200,
		reason: 'computed, no service',
	},
	{
		group: 'protocol discovery',
		name: 'protected resource metadata, MCP 3D',
		address: '/.well-known/oauth-protected-resource/api/mcp/3d',
		client: MCP_HOST,
		status: 200,
		reason: 'computed, no service',
	},
	{
		group: 'protocol discovery',
		name: 'agent card',
		address: '/.well-known/agent-card.json',
		client: MCP_HOST,
		status: 200,
		reason: 'computed, no service',
	},
	{
		group: 'protocol discovery',
		name: 'public MCP, GET',
		address: '/api/mcp/public',
		client: MCP_HOST,
		status: 405,
		reason: 'no event stream is offered',
	},
	{
		group: 'security',
		name: 'scanner probe for a secret file',
		address: '/.env',
		client: SCANNER,
		status: 404,
		reason: 'not found, no service',
	},
	{
		group: 'security',
		name: 'unknown API address',
		address: '/api/no-such-endpoint',
		client: SCANNER,
		status: 404,
		reason: 'not found, no service',
	},
	{
		group: 'security',
		name: 'cross-site form post',
		address: '/feedback',
		client: withHeaders(SCANNER, {
			'content-type': 'application/x-www-form-urlencoded',
			origin: 'https://elsewhere.example',
		}),
		request: post('message=x'),
		status: 403,
		reason: 'refused on its origin, before any work',
	},
	{
		group: 'security',
		name: 'scheduled job address without its secret',
		address: '/api/cron/due',
		client: SCANNER,
		status: 401,
		reason: 'refused before the job is looked at',
	},
	{
		group: 'security',
		name: 'administration without a session',
		address: '/admin',
		client: BROWSER_CLIENT,
		status: 303,
		reason: 'sent to sign-in with no lookup',
	},
	{
		group: 'rejection',
		name: 'hosted Pattern MCP while the surface is off',
		address: '/api/mcp/patterns',
		client: MCP_HOST,
		request: INITIALIZE,
		status: 404,
		reason: 'off by default: nothing is checked',
	},
	{
		group: 'rejection',
		name: 'v10r Lab MCP without a token',
		address: '/api/mcp/v10r-lab',
		client: MCP_HOST,
		request: INITIALIZE,
		status: 401,
		reason: 'local entry limit, then the challenge',
	},
	{
		group: 'rejection',
		name: 'MCP 3D without a token',
		address: '/api/mcp/3d',
		client: MCP_HOST,
		request: INITIALIZE,
		status: 401,
		redis: 1,
		reason: ONE_LIMITER,
	},
	{
		group: 'rejection',
		name: 'administrator MCP with a wrong bearer',
		address: '/api/mcp/admin',
		client: withHeaders(MCP_HOST, { authorization: 'Bearer wrong' }),
		request: rpc('ping'),
		status: 401,
		redis: 1,
		database: 2,
		reason: 'limiter, then the daily write budget count and one rejection row (RE-02 D8, owner decision open)',
	},
	{
		group: 'rejection',
		name: 'private MCP with a wrong bearer',
		address: '/api/mcp/private',
		client: withHeaders(MCP_HOST, { authorization: 'Bearer wrong' }),
		request: rpc('ping'),
		status: 401,
		redis: 1,
		database: 2,
		reason: 'as the administrator MCP',
	},
	{
		group: 'keep-alive',
		name: 'public MCP ping',
		address: '/api/mcp/public',
		client: MCP_HOST,
		request: rpc('ping'),
		status: 200,
		redis: 1,
		reason: 'one limiter command; pings are counted in memory, not written (#316)',
	},
	{
		group: 'keep-alive',
		name: 'public MCP initialize',
		address: '/api/mcp/public',
		client: MCP_HOST,
		request: INITIALIZE,
		status: 200,
		redis: 1,
		database: 2,
		reason: 'limiter, then the deferred budget count and one telemetry row',
	},
	{
		group: 'keep-alive',
		name: 'experiences MCP ping',
		address: '/api/mcp/experiences',
		client: MCP_HOST,
		request: rpc('ping'),
		status: 200,
		reason: 'local limit, no service',
	},
];

export function declaredDynamicRoutes(staticDeliverySource: string): Record<string, string> {
	const table = /export const DYNAMIC_PUBLIC_ROUTES[^=]*= \{([\s\S]*?)\n\};/.exec(staticDeliverySource)?.[1] ?? '';
	return Object.fromEntries(
		[...table.matchAll(/^\t'([^']+)': '([a-z]+)',$/gm)].map((match) => [match[1], match[2]] as const),
	);
}

function declaredRouteFor(routes: Readonly<Record<string, string>>, ...candidates: string[]): string | null {
	for (const candidate of candidates)
		for (const key of Object.keys(routes)) {
			const covers = key.endsWith('/*')
				? candidate === key.slice(0, -2) || candidate.startsWith(key.slice(0, -1))
				: candidate === key;
			if (covers) return key;
		}
	return null;
}

export async function publishedAddresses(
	site: CrawlSite,
	sitemaps: readonly string[],
	homes: readonly string[],
): Promise<string[]> {
	const addresses = new Set<string>(sitemapAddresses(...sitemaps));
	for (const home of homes) {
		addresses.add(home);
		const page = await site.answer(home, BROWSER_CLIENT, false);
		for (const address of linkedAddresses(page.body, home)) addresses.add(address);
	}
	return [...addresses];
}

export function sitemapAddresses(...sitemaps: string[]): string[] {
	const addresses = new Set<string>();
	for (const sitemap of sitemaps)
		for (const [, location] of sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)) {
			const url = new URL(location.replaceAll('&amp;', '&'));
			addresses.add(url.pathname + url.search);
		}
	return [...addresses];
}

function workOf(answer: SiteAnswer): ServiceWork {
	const count = (service: keyof ServiceWork) => answer.serviceCalls.filter((call) => call.service === service).length;
	return { database: count('database'), redis: count('redis'), other: count('other') };
}

function overWork(observed: ServiceWork, declared: Partial<ServiceWork>): string[] {
	return (Object.keys(NO_WORK) as (keyof ServiceWork)[])
		.filter((service) => observed[service] > (declared[service] ?? 0))
		.map((service) => `${observed[service]} ${service} call(s), at most ${declared[service] ?? 0} declared`);
}

export interface DynamicRouteResult {
	route: string;
	kind: string;
	addresses: number;
	work: ServiceWork;
}

export interface AccessCaseResult {
	group: AccessGroup;
	name: string;
	status: number;
	answeredBy: SiteAnswer['answeredBy'];
	work: ServiceWork;
}

export interface AccessReport {
	browsing: {
		addresses: number;
		requests: number;
		files: number;
		functions: number;
		signInRedirects: number;
		batchCommands: number;
		routes: DynamicRouteResult[];
	};
	cases: AccessCaseResult[];
	failures: string[];
}

const settled = (millis: number) => new Promise((done) => setTimeout(done, millis));

async function run(
	site: CrawlSite,
	plan: AccessPlan,
	address: string,
	client: CrawlClient,
	request?: SiteRequest,
): Promise<[SiteAnswer, ServiceWork]> {
	const answer = await site.answer(address, client, true, request);
	if (answer.answeredBy === 'function') await settled(plan.settleMillis);
	return [answer, workOf(answer)];
}

async function checkBrowsing(
	site: CrawlSite,
	plan: AccessPlan,
	addresses: readonly string[],
): Promise<[AccessReport['browsing'], string[]]> {
	const failures: string[] = [];
	const routes = new Map<string, DynamicRouteResult>();
	const warmed = new Set<string>();
	let batchCommands = 0;
	let requests = 0;
	let files = 0;
	let functions = 0;
	let signInRedirects = 0;
	for (const address of addresses)
		for (const client of plan.clients) {
			if (plan.signInEntry.test(address)) continue;
			requests++;
			let at = address;
			let routed = await site.answer(at, client, false);
			for (let hop = 0; hop < MAX_REDIRECTS && routed.answeredBy === 'route' && routed.location; hop++) {
				at = new URL(routed.location, `http://localhost${at}`).pathname;
				routed = await site.answer(at, client, false);
			}
			const who = `${client.name} ${address}`;
			if (routed.answeredBy === 'file') {
				files++;
				continue;
			}
			if (plan.signInEntry.test(at)) {
				signInRedirects++;
				continue;
			}
			if (routed.answeredBy !== 'function' || !routed.target) {
				failures.push(`${who}: a published address answers ${routed.status} without a file`);
				continue;
			}
			functions++;
			const path = at.split('?')[0].replace(LOCALE_PREFIX, '') || '/';
			const route = routed.target.startsWith(PUBLIC_PAGES) ? routed.target.slice(PUBLIC_PAGES.length) : routed.target;
			const declared = declaredRouteFor(plan.dynamicRoutes, route, path);
			const allowed = declared ? (plan.serviceWork[declared] ?? null) : (plan.undeclared[routed.target] ?? null);
			if (!declared && !allowed) {
				failures.push(
					`${who}: ordinary browsing runs the function ${routed.target}, which is not a declared exception. ` +
						'Serve the page as a file, or declare its route in DYNAMIC_PUBLIC_ROUTES with its reason.',
				);
				continue;
			}
			const key = declared ?? routed.target;
			const result = routes.get(key) ?? {
				route: key,
				kind: declared ? plan.dynamicRoutes[declared] : 'file listing',
				addresses: 0,
				work: { ...NO_WORK },
			};
			routes.set(key, result);
			result.addresses++;
			if (LOCALE_PREFIX.test(at)) continue;
			if (!warmed.has(routed.target)) {
				warmed.add(routed.target);
				await run(site, plan, at, client);
			}
			const [answer, work] = await run(site, plan, at, client);
			const beyond = work.redis - (allowed?.redis ?? 0);
			if (client === CRAWLER_CLIENT && beyond > 0) {
				batchCommands += beyond;
				work.redis -= beyond;
			}
			for (const problem of overWork(work, allowed ?? {}))
				failures.push(
					`${who} (${key}): ${problem}. An anonymous page view may not grow its service work: ` +
						'remove the call, or declare it in ANONYMOUS_SERVICE_WORK with its reason.',
				);
			for (const service of Object.keys(NO_WORK) as (keyof ServiceWork)[])
				result.work[service] = Math.max(result.work[service], work[service]);
			if (answer.status >= 500 && work.database === 0 && answer.status !== 503)
				failures.push(`${who} (${key}): status ${answer.status} with no database call to explain it`);
		}
	if (batchCommands > plan.crawlerBatches.redis)
		failures.push(
			`crawler requests spent ${batchCommands} Redis commands beyond their routes' declared work, at most ` +
				`${plan.crawlerBatches.redis} allowed for the whole run (${plan.crawlerBatches.reason}). ` +
				'A crawler page view may not cost a shared command of its own.',
		);
	for (const key of Object.keys(plan.serviceWork))
		if (!(key in plan.dynamicRoutes))
			failures.push(`ANONYMOUS_SERVICE_WORK names ${key}, which DYNAMIC_PUBLIC_ROUTES does not declare`);
	return [
		{
			addresses: addresses.length,
			requests,
			files,
			functions,
			signInRedirects,
			batchCommands,
			routes: [...routes.values()],
		},
		failures,
	];
}

async function checkCases(site: CrawlSite, plan: AccessPlan): Promise<[AccessCaseResult[], string[]]> {
	const failures: string[] = [];
	const results: AccessCaseResult[] = [];
	const warmed = new Set<string>();
	for (const accessCase of plan.cases) {
		const { address, client, request } = accessCase;
		const routed = await site.answer(address, client, false);
		if (routed.target && !warmed.has(routed.target)) {
			warmed.add(routed.target);
			await run(site, plan, address, client, request);
		}
		const [answer, work] = await run(site, plan, address, client, request);
		results.push({
			group: accessCase.group,
			name: accessCase.name,
			status: answer.status,
			answeredBy: answer.answeredBy,
			work,
		});
		const who = `${accessCase.group}: ${accessCase.name} (${request?.method ?? 'GET'} ${address})`;
		const databaseFailed = work.database > 0 && answer.status >= 500;
		if (answer.status !== accessCase.status && !databaseFailed)
			failures.push(`${who}: status ${answer.status}, expected ${accessCase.status}`);
		for (const problem of overWork(work, accessCase))
			failures.push(`${who}: ${problem} (${accessCase.reason}). A bounded exception may not grow unnoticed.`);
	}
	return [results, failures];
}

export async function checkAccess(
	site: CrawlSite,
	plan: AccessPlan,
	addresses: readonly string[],
): Promise<AccessReport> {
	const [browsing, browsingFailures] = await checkBrowsing(site, plan, addresses);
	const [cases, caseFailures] = await checkCases(site, plan);
	return { browsing, cases, failures: [...browsingFailures, ...caseFailures] };
}

const describeWork = (work: ServiceWork) => `database ${work.database}, redis ${work.redis}, other ${work.other}`;

export function costOfRuns(runs: number, settledFactor = false): number {
	const traffic = { requests: runs, functionRuns: runs, fileGb: 0 };
	const none = { requests: 0, functionRuns: 0, fileGb: 0 };
	const storage = { functionBytes: 0, staticBytes: 0 };
	const scenario = { retained: 0, deploys: 0, runFactor: settledFactor ? rates.functionRun.settled.factor : 1 };
	return dayCost(traffic, storage, scenario).range.central - dayCost(none, storage, scenario).range.central;
}

export function formatAccessReport(report: AccessReport): string {
	const { browsing } = report;
	const lines = [
		`ordinary browsing: ${browsing.addresses} published addresses, ${browsing.requests} requests ` +
			`(${browsing.files} files, ${browsing.signInRedirects} sent to sign-in by the routing table, ` +
			`${browsing.functions} declared function runs)`,
		...browsing.routes.map(
			(route) => `  ${route.kind.padEnd(12)} ${route.route}: ${route.addresses} requests; ${describeWork(route.work)}`,
		),
		`  crawler hit batches: ${browsing.batchCommands} Redis commands in the whole run`,
		'bounded exceptions, one warm request each:',
		...report.cases.map(
			(result) =>
				`  ${result.group.padEnd(18)} ${String(result.status).padEnd(4)} ${describeWork(result.work).padEnd(34)} ${result.name}`,
		),
	];
	const perThousand = costOfRuns(1000);
	const settledPerThousand = costOfRuns(1000, true);
	const inC = (dollars: number) => (dollars / rates.targets.ambition).toFixed(2);
	lines.push(
		`modeled: 1,000 refused or keep-alive requests are 1,000 function runs, $${perThousand.toFixed(4)} ` +
			`(${inC(perThousand)} C) at the mix average, $${settledPerThousand.toFixed(4)} (${inC(settledPerThousand)} C) ` +
			'at the settled factor; entitlement saves what follows the gate, never the run',
	);
	for (const group of ['rejection', 'keep-alive'] as const) {
		const worst = report.cases
			.filter((result) => result.group === group)
			.reduce(
				(max, result) => ({
					database: Math.max(max.database, result.work.database),
					redis: Math.max(max.redis, result.work.redis),
					other: Math.max(max.other, result.work.other),
				}),
				NO_WORK,
			);
		lines.push(`measured: the costliest ${group} request makes ${describeWork(worst)}`);
	}
	if (report.failures.length > 0)
		lines.push(`FAILED (${report.failures.length}):`, ...report.failures.map((failure) => `  - ${failure}`));
	else lines.push('passed');
	return lines.join('\n');
}

export type AccessSeed =
	| 'published-page-rendered'
	| 'form-page-queries'
	| 'refused-token-reads-database'
	| 'ping-writes-rows'
	| 'scanner-probe-counted'
	| 'crawler-hit-written-each-time';

export const ACCESS_SEEDS: Readonly<Record<AccessSeed, string>> = {
	'published-page-rendered': 'a page the home page links to (/cost-efficiency) is rendered by an undeclared function',
	'form-page-queries': 'a form showcase page queries the database on every anonymous view',
	'refused-token-reads-database': 'a call without a token reads the database before it is refused',
	'ping-writes-rows': 'every keep-alive ping writes a telemetry row again (the state before #316)',
	'scanner-probe-counted': 'an unknown address spends a shared limiter command',
	'crawler-hit-written-each-time': 'every crawler hit on a function is written to Redis at once, not in batches',
};

export function seededSite(site: CrawlSite, seed: AccessSeed): CrawlSite {
	const extra = (answer: SiteAnswer, service: keyof ServiceWork, calls: number): SiteAnswer => ({
		...answer,
		serviceCalls: [...answer.serviceCalls, ...Array.from({ length: calls }, () => ({ service, host: 'seeded' }))],
	});
	return {
		async answer(address, client, run, request) {
			const answer = await site.answer(address, client, run, request);
			const path = address.split('?')[0];
			if (seed === 'published-page-rendered' && /^(?:\/(?:de|ru))?\/cost-efficiency$/.test(path))
				return { ...answer, answeredBy: 'function', target: `${PUBLIC_PAGES}/cost-efficiency`, serviceCalls: [] };
			if (!run || answer.answeredBy !== 'function') return answer;
			if (seed === 'form-page-queries' && path === '/showcases/name-check' && !request)
				return extra(answer, 'database', 1);
			if (seed === 'refused-token-reads-database' && answer.status === 401 && path === '/api/mcp/v10r-lab')
				return extra(answer, 'database', 1);
			if (seed === 'ping-writes-rows' && path === '/api/mcp/public' && request?.body.includes('"ping"'))
				return extra(answer, 'database', 2);
			if (seed === 'crawler-hit-written-each-time' && client === CRAWLER_CLIENT && !request)
				return extra(answer, 'redis', 1);
			if (seed === 'scanner-probe-counted' && answer.status === 404 && client.name === 'scanner')
				return extra(answer, 'redis', 1);
			return answer;
		},
	};
}

export function accessPlan(staticDeliverySource: string): AccessPlan {
	return {
		clients: [BROWSER_CLIENT, CRAWLER_CLIENT],
		dynamicRoutes: declaredDynamicRoutes(staticDeliverySource),
		serviceWork: ANONYMOUS_SERVICE_WORK,
		undeclared: UNDECLARED_FUNCTIONS,
		crawlerBatches: CRAWLER_BATCHES,
		signInEntry: /^(?:\/(?:de|ru))?\/auth\//,
		cases: ACCESS_CASES,
		settleMillis: 60,
	};
}

if (process.argv[1]?.endsWith('access-cost.ts')) {
	const at = process.argv.indexOf('--seed');
	const seed = at === -1 ? undefined : (process.argv[at + 1] as AccessSeed);
	if (seed && !(seed in ACCESS_SEEDS)) {
		console.error(`unknown seed ${seed}; one of: ${Object.keys(ACCESS_SEEDS).join(', ')}`);
		process.exit(2);
	}
	const output = resolve('.vercel/output');
	if (!existsSync(resolve(output, 'config.json'))) {
		console.error('access-cost: no build output; run `NODE_ENV=production bun run build` first');
		process.exit(2);
	}
	placeholderEnvironment();
	process.env.BETTER_AUTH_URL = 'http://localhost';
	process.env.DATABASE_URL = 'postgresql://access:cost@access-cost.neon.tech/none';
	process.env.MCP_ADMIN_TOKEN = 'access-cost-admin-token-0123456789abcdef';
	process.env.MCP_PRIVATE_TOKEN = 'access-cost-private-token-0123456789abcdef';
	if (seed) console.log(`seeded regression: ${seed}: ${ACCESS_SEEDS[seed]}`);
	const read = (file: string) => readFileSync(resolve(output, 'static', file), 'utf-8');
	const built = buildOutputSite(output);
	const addresses = await publishedAddresses(
		built,
		[read('sitemap.xml'), read('sitemap-pages.xml')],
		['/', '/de', '/ru'],
	);
	const report = await checkAccess(
		seed ? seededSite(built, seed) : built,
		accessPlan(readFileSync(resolve('src/lib/server/http/static-delivery.ts'), 'utf-8')),
		addresses,
	);
	if (process.argv.includes('--json')) console.log(JSON.stringify(report, null, 1));
	console.log(formatAccessReport(report));
	process.exit(report.failures.length > 0 ? 1 : 0);
}
