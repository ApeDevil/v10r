import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DYNAMIC_PUBLIC_ROUTES } from '../../src/lib/server/http/static-delivery.ts';
import {
	ACCESS_CASES,
	ACCESS_SEEDS,
	type AccessCase,
	type AccessPlan,
	type AccessSeed,
	ANONYMOUS_SERVICE_WORK,
	accessPlan,
	checkAccess,
	costOfRuns,
	declaredDynamicRoutes,
	formatAccessReport,
	publishedAddresses,
	type ServiceWork,
	seededSite,
	sitemapAddresses,
} from './access-cost.ts';
import {
	BROWSER_CLIENT,
	CRAWLER_CLIENT,
	type CrawlSite,
	type OutboundCall,
	type SiteAnswer,
	type SiteRequest,
} from './crawl-regression.ts';

const PUBLIC_PAGES = '/[[locale=locale]]/(public)';
const SOURCE = readFileSync(resolve('src/lib/server/http/static-delivery.ts'), 'utf-8');

interface Page {
	target?: string;
	status?: number;
	work?: Partial<ServiceWork>;
}

const PUBLISHED: Readonly<Record<string, Page>> = {
	'/': {},
	'/cost-efficiency': {},
	'/de/cost-efficiency': {},
	'/showcases/name-check': { target: `${PUBLIC_PAGES}/showcases/name-check` },
	'/de/showcases/name-check': { target: `${PUBLIC_PAGES}/showcases/name-check` },
	'/showcases/analytics/overview': {
		target: `${PUBLIC_PAGES}/showcases/analytics/overview`,
		status: 500,
		work: { database: 5 },
	},
	'/showcases/cycle/form': { target: `${PUBLIC_PAGES}/showcases/cycle/form`, work: { database: 1 } },
	'/showcases/jobs': { target: `${PUBLIC_PAGES}/showcases/jobs`, work: { database: 1 } },
	'/sitemap-blog.xml': { target: '/sitemap-blog.xml', work: { database: 1 } },
};

function calls(work: Partial<ServiceWork> = {}): OutboundCall[] {
	return (Object.entries(work) as [keyof ServiceWork, number][]).flatMap(([service, count]) =>
		Array.from({ length: count }, () => ({ service, host: 'fixture' })),
	);
}

function answer(page: Page | undefined, run: boolean): SiteAnswer {
	const answeredBy = page?.target ? 'function' : page ? 'file' : 'route';
	return {
		answeredBy,
		target: page?.target ?? (page ? 'file.html' : null),
		status: page ? (run ? (page.status ?? 200) : 200) : 404,
		location: null,
		contentType: 'text/html',
		headers: {},
		body: '',
		bytes: 0,
		serviceCalls: run ? calls(page?.work) : [],
		coldStart: false,
		logLines: 0,
	};
}

const caseKey = (address: string, request?: SiteRequest) =>
	`${request?.method ?? 'GET'} ${address} ${request?.body ?? ''}`;

function site(overrides: Record<string, Page> = {}, cases: readonly AccessCase[] = ACCESS_CASES): CrawlSite {
	const pages: Record<string, Page> = { ...PUBLISHED, ...overrides };
	const exceptions = new Map(
		cases.map((accessCase) => [
			`${caseKey(accessCase.address, accessCase.request)} ${accessCase.client.headers.authorization ?? ''}`,
			{ target: `function:${accessCase.address.split('?')[0]}`, status: accessCase.status, work: accessCase },
		]),
	);
	return {
		async answer(address, client, run, request) {
			const page =
				pages[address] ?? exceptions.get(`${caseKey(address, request)} ${client.headers.authorization ?? ''}`);
			return answer(page, run);
		},
	};
}

const plan = (overrides: Partial<AccessPlan> = {}): AccessPlan => ({
	...accessPlan(SOURCE),
	settleMillis: 0,
	...overrides,
});
const published = Object.keys(PUBLISHED);

describe('access cost check', () => {
	it('passes when published addresses are files or declared routes inside their declared work', async () => {
		const report = await checkAccess(site(), plan(), published);
		expect(report.failures).toEqual([]);
		expect(report.browsing).toMatchObject({ addresses: 9, requests: 18, files: 6, functions: 12, batchCommands: 0 });
		expect(formatAccessReport(report)).toMatch(/passed$/);
	});

	it('fails a published address that an undeclared function answers, and says how to settle it', async () => {
		const report = await checkAccess(
			site({ '/de/cost-efficiency': { target: `${PUBLIC_PAGES}/cost-efficiency` } }),
			plan(),
			published,
		);
		expect(report.failures).toHaveLength(2);
		expect(report.failures[0]).toContain(
			`browser /de/cost-efficiency: ordinary browsing runs the function ${PUBLIC_PAGES}/cost-efficiency, which is not a declared exception`,
		);
		expect(report.failures[0]).toContain('DYNAMIC_PUBLIC_ROUTES');
	});

	it('fails a published address that is neither a file nor a function', async () => {
		const report = await checkAccess(site(), plan(), ['/gone']);
		expect(report.failures.slice(0, 1)).toEqual(['browser /gone: a published address answers 404 without a file']);
	});

	it('follows a redirect the routing table answers to the file behind it', async () => {
		const redirecting: CrawlSite = {
			answer: async (address, client, run, request) =>
				address === '/showcases/forms'
					? { ...answer(undefined, run), status: 303, location: '/cost-efficiency' }
					: site().answer(address, client, run, request),
		};
		const report = await checkAccess(redirecting, plan(), ['/showcases/forms']);
		expect(report.failures).toEqual([]);
		expect(report.browsing.files).toBe(2);
	});

	it('holds a declared route to zero service work unless its work is declared', async () => {
		const form = '/showcases/name-check';
		const report = await checkAccess(
			site({ [form]: { target: `${PUBLIC_PAGES}${form}`, work: { database: 1 } } }),
			plan(),
			published,
		);
		expect(report.failures.join('\n')).toContain(`crawler ${form} (${form}): 1 database call(s), at most 0 declared`);
	});

	it('holds a live route to the work it declares', async () => {
		const live = '/showcases/analytics/overview';
		const report = await checkAccess(
			site({ [live]: { target: `${PUBLIC_PAGES}${live}`, work: { database: 6 } } }),
			plan(),
			published,
		);
		expect(report.failures.join('\n')).toContain('6 database call(s), at most 5 declared');
	});

	it('lets crawler hit batches draw from one small allowance for the whole run, and no further', async () => {
		const form = '/showcases/name-check';
		const batched = site({ [form]: { target: `${PUBLIC_PAGES}${form}`, work: { redis: 2 } } });
		const report = await checkAccess(batched, plan({ clients: [CRAWLER_CLIENT] }), published);
		expect(report.failures).toEqual([]);
		expect(report.browsing.batchCommands).toBe(2);
		const tight = plan({ clients: [CRAWLER_CLIENT], crawlerBatches: { redis: 1, reason: 'fixture' } });
		expect((await checkAccess(batched, tight, published)).failures).toEqual([
			expect.stringContaining("crawler requests spent 2 Redis commands beyond their routes' declared work"),
		]);
		const browser = await checkAccess(batched, plan({ clients: [BROWSER_CLIENT] }), published);
		expect(browser.failures.join('\n')).toContain('2 redis call(s), at most 0 declared');
	});

	it('measures only the base locale of a declared route and counts the others as routed', async () => {
		const localized = '/de/showcases/name-check';
		const report = await checkAccess(
			site({ [localized]: { target: `${PUBLIC_PAGES}/showcases/name-check`, work: { database: 9 } } }),
			plan(),
			published,
		);
		expect(report.failures).toEqual([]);
	});

	it('fails a bounded exception that answers another status or makes more calls than it declares', async () => {
		const ping = ACCESS_CASES.find((accessCase) => accessCase.name === 'public MCP ping') as AccessCase;
		const grown = ACCESS_CASES.map((accessCase) =>
			accessCase === ping ? { ...accessCase, status: 500, database: 0, redis: 3 } : accessCase,
		);
		const report = await checkAccess(site({}, grown), plan(), published);
		expect(report.failures).toEqual([
			expect.stringContaining('keep-alive: public MCP ping (POST /api/mcp/public): status 500, expected 200'),
			expect.stringContaining('public MCP ping (POST /api/mcp/public): 3 redis call(s), at most 1 declared'),
		]);
	});

	it('accepts a server error from an exception whose database call the mock refused', async () => {
		const consent = ACCESS_CASES.find((accessCase) => accessCase.name === 'consent choice') as AccessCase;
		const failed = ACCESS_CASES.map((accessCase) =>
			accessCase === consent ? { ...accessCase, status: 500 } : accessCase,
		);
		expect((await checkAccess(site({}, failed), plan(), published)).failures).toEqual([]);
	});

	it.each(Object.keys(ACCESS_SEEDS) as AccessSeed[])('seeded regression fails: %s', async (seed) => {
		const report = await checkAccess(seededSite(site(), seed), plan(), published);
		expect(report.failures.length, ACCESS_SEEDS[seed]).toBeGreaterThan(0);
		expect(formatAccessReport(report)).toContain('FAILED');
	});
});

describe('declared exceptions', () => {
	it('reads the dynamic routes exactly as static delivery declares them', () => {
		expect(declaredDynamicRoutes(SOURCE)).toEqual(DYNAMIC_PUBLIC_ROUTES);
	});

	it('declares service work only for declared dynamic routes, each with its reason', () => {
		for (const [route, work] of Object.entries(ANONYMOUS_SERVICE_WORK)) {
			expect(DYNAMIC_PUBLIC_ROUTES[route], route).toBeDefined();
			expect(work.reason.length, route).toBeGreaterThan(10);
		}
	});

	it('fails a plan whose service work names a route that is no longer dynamic', async () => {
		const stale = plan({
			serviceWork: { ...ANONYMOUS_SERVICE_WORK, '/cost-efficiency': { database: 1, reason: 'stale row' } },
		});
		expect((await checkAccess(site(), stale, published)).failures).toContain(
			'ANONYMOUS_SERVICE_WORK names /cost-efficiency, which DYNAMIC_PUBLIC_ROUTES does not declare',
		);
	});

	it('keeps sign-in, protocol discovery and security answers free of database work', () => {
		for (const accessCase of ACCESS_CASES)
			if (['sign-in', 'protocol discovery', 'security'].includes(accessCase.group))
				expect(accessCase.database ?? 0, accessCase.name).toBe(0);
	});

	it('names every exception once and gives each a reason', () => {
		const names = ACCESS_CASES.map((accessCase) => accessCase.name);
		expect(new Set(names).size).toBe(names.length);
		for (const accessCase of ACCESS_CASES) expect(accessCase.reason.length, accessCase.name).toBeGreaterThan(10);
	});
});

describe('published addresses and modeled cost', () => {
	it('reads each location of the sitemaps once, with its query', () => {
		const sitemap =
			'<url><loc>https://www.v10r.dev/de/cost-efficiency</loc></url><url><loc>https://www.v10r.dev/x?a=1&amp;b=2</loc></url>';
		expect(sitemapAddresses(sitemap, sitemap)).toEqual(['/de/cost-efficiency', '/x?a=1&b=2']);
	});

	it('adds what each home page links to, and leaves the sign-in entry to its access case', async () => {
		const home: CrawlSite = {
			answer: async (address) => ({
				...answer({}, false),
				body:
					address === '/de'
						? '<a href="/de/cost-efficiency">c</a><a href="/de/auth/login">in</a>'
						: '<a href="/cost-efficiency">c</a>',
			}),
		};
		const addresses = await publishedAddresses(home, ['<loc>https://www.v10r.dev/docs</loc>'], ['/', '/de']);
		expect(addresses).toEqual(['/docs', '/', '/cost-efficiency', '/de', '/de/cost-efficiency', '/de/auth/login']);
		const report = await checkAccess(site(), plan(), ['/de/auth/login', '/cost-efficiency']);
		expect(report.browsing).toMatchObject({ requests: 2, files: 2 });
	});

	it('prices a thousand refused requests as a thousand function runs', () => {
		expect(costOfRuns(1000)).toBeCloseTo(0.0033, 4);
		expect(costOfRuns(1000, true)).toBeGreaterThan(costOfRuns(1000));
		expect(costOfRuns(0)).toBe(0);
	});
});
