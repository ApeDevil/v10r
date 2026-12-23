import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { BuildOutputRoute } from '../build/carry-vercel-json.ts';
import {
	BROWSER_CLIENT,
	buildOutputSite,
	type CrawlCase,
	type CrawlPlan,
	checkCrawl,
	formAddresses,
	formatCrawlReport,
	functionFamily,
} from './crawl-regression.ts';

const RECORD_ROUTE = '/ontology/[id]';
const RENDERED_COND: BuildOutputRoute = {
	src: '^/ontology/([^/]+?)$',
	has: [{ type: 'query', key: 'cond' }],
	dest: RECORD_ROUTE,
};

const FILES: Record<string, string> = {
	'ontology.html':
		'<a href="/ontology/a">a</a><a href="/ontology/b?view=wheel">b</a><a href="https://elsewhere.example/">x</a>',
	'ontology/a.html':
		'<a href="/ontology?id=a&amp;from=strata">atlas</a><a rel="nofollow" href="/ontology/a?cond=c1">c1</a>',
	'ontology/b.html': '<a href="/ontology/a?view=plate">a</a><a href="/blog">out of scope</a>',
};

const RENDER = `export default { fetch: async () => new Response('<p>rendered</p>', { headers: { 'content-type': 'text/html' } }) };`;

function fixture(routes: BuildOutputRoute[], handler = RENDER, files = FILES): string {
	const dir = mkdtempSync(join(tmpdir(), 'crawl-regression-'));
	const overrides = Object.fromEntries(Object.keys(files).map((file) => [file, { path: file.replace(/\.html$/, '') }]));
	writeFileSync(
		join(dir, 'config.json'),
		JSON.stringify({ version: 3, routes: [...routes, { handle: 'filesystem' }], overrides }),
	);
	for (const [path, body] of Object.entries(files)) {
		mkdirSync(dirname(join(dir, 'static', path)), { recursive: true });
		writeFileSync(join(dir, 'static', path), body);
	}
	const func = join(dir, 'functions', `${RECORD_ROUTE}.func`);
	mkdirSync(func, { recursive: true });
	writeFileSync(join(func, '.vc-config.json'), JSON.stringify({ handler: 'index.mjs' }));
	writeFileSync(join(func, 'index.mjs'), handler);
	return dir;
}

const fileCase = (address: string): CrawlCase => ({ name: 'record', address, client: BROWSER_CLIENT, expect: 'file' });
const functionCase = (address: string): CrawlCase => ({
	name: 'settled condition',
	address,
	client: BROWSER_CLIENT,
	expect: 'function',
});

function plan(overrides: Partial<CrawlPlan> = {}): CrawlPlan {
	return {
		cases: [fileCase('/ontology/a?view=wheel'), fileCase('/ontology?id=a&id=a'), functionCase('/ontology/a?cond=c1')],
		starts: ['/ontology'],
		scope: /^\/ontology(?:\/|$)/,
		client: BROWSER_CLIENT,
		limits: {
			maxAddresses: 100,
			maxDepth: 4,
			maxBytes: 1_000_000,
			maxMillis: 10_000,
			maxHops: 3,
			maxLogLinesPerRequest: 0,
		},
		coldStartDatabaseCalls: { max: 0, reason: 'none in the fixture' },
		allowances: { [`${RECORD_ROUTE}?cond`]: { max: 1, reason: 'the fixture links one condition' } },
		...overrides,
	};
}

describe('crawl regression check', () => {
	it('passes on a build whose static cases are files and whose crawl ends inside its bounds', async () => {
		const report = await checkCrawl(buildOutputSite(fixture([RENDERED_COND])), plan());
		expect(report.failures).toEqual([]);
		expect(report.cases.map((result) => result.functionRuns)).toEqual([0, 0, 1]);
		expect(report.crawl).toMatchObject({
			addresses: 6,
			parsedFiles: 3,
			functionAddresses: 1,
			outOfScope: 1,
			external: 1,
			truncated: null,
		});
		expect(report.crawl.families).toEqual({
			[`${RECORD_ROUTE}?cond`]: { addresses: 1, example: '/ontology/a?cond=c1' },
		});
		expect(formatCrawlReport(report)).toMatch(/exhausted\n[\s\S]*passed$/);
	});

	it('fails a designated static case that runs a function, and says where to answer it from', async () => {
		const viewRendered: BuildOutputRoute = { ...RENDERED_COND, has: [{ type: 'query', key: 'view' }] };
		const report = await checkCrawl(buildOutputSite(fixture([viewRendered, RENDERED_COND])), plan());
		expect(report.failures).toContainEqual(
			expect.stringMatching(
				/^record \(browser\) \/ontology\/a\?view=wheel: designated static, but ran 1 function.*REQUEST_STATE/,
			),
		);
		expect(report.failures).toContainEqual(
			expect.stringMatching(/undeclared function family \/ontology\/\[id\]\?view \(e\.g\. \/ontology\/b\?view=wheel\)/),
		);
	});

	it('fails a redirect cycle and a chain longer than the hop bound', async () => {
		const cycle: BuildOutputRoute[] = [
			{ src: '^/ontology/a$', status: 308, headers: { Location: '/ontology/a/' } },
			{ src: '^/ontology/a/$', status: 308, headers: { Location: '/ontology/a' } },
		];
		const cycled = await checkCrawl(buildOutputSite(fixture([...cycle, RENDERED_COND])), plan());
		expect(cycled.failures).toContainEqual(expect.stringContaining('redirect cycle back to /ontology/a'));

		const chain: BuildOutputRoute[] = [
			{ src: '^/ontology/b$', status: 307, headers: { Location: '/ontology/c' } },
			{ src: '^/ontology/c$', status: 307, headers: { Location: '/ontology/a' } },
		];
		const long = await checkCrawl(
			buildOutputSite(fixture([...chain, RENDERED_COND])),
			plan({ cases: [fileCase('/ontology/b')], limits: { ...plan().limits, maxHops: 1 } }),
		);
		expect(long.failures).toContainEqual(expect.stringContaining('more than 1 redirects'));
	});

	it('fails visibly when the crawl is cut short or a declared family passes its ceiling', async () => {
		const report = await checkCrawl(
			buildOutputSite(fixture([RENDERED_COND])),
			plan({
				limits: { ...plan().limits, maxAddresses: 3 },
				allowances: { [`${RECORD_ROUTE}?cond`]: { max: 0, reason: 'none allowed' } },
			}),
		);
		expect(report.crawl.truncated).toBe('maxAddresses 3 reached at depth 2 with 3 address(es) still queued');
		expect(report.failures).toContainEqual(
			expect.stringMatching(/^crawl truncated: .* \(busiest: \/ontology 1, \/ontology\/a 1/),
		);

		const deep = await checkCrawl(
			buildOutputSite(fixture([RENDERED_COND])),
			plan({ limits: { ...plan().limits, maxDepth: 0 } }),
		);
		expect(deep.failures).toContainEqual(expect.stringContaining('crawl truncated: maxDepth 0 passed at depth 1'));

		const ceiling = await checkCrawl(
			buildOutputSite(fixture([RENDERED_COND])),
			plan({ allowances: { [`${RECORD_ROUTE}?cond`]: { max: 0, reason: 'none allowed' } } }),
		);
		expect(ceiling.failures).toContainEqual(
			expect.stringContaining(`1 link(s) into ${RECORD_ROUTE}?cond, ceiling 0 (none allowed)`),
		);
	});

	it('counts database calls, outbound calls and log lines of a warm request, and keeps cold-start work apart', async () => {
		const chatty = `export default { fetch: async (request) => {
			await fetch('https://ep-fixture.eu-central-1.aws.neon.tech/sql', { method: 'POST', body: '{}' });
			if (new URL(request.url).searchParams.get('cond') === 'c2') await fetch('https://api.example.com/v1');
			console.warn('page-request buffer: 1 requests not recorded');
			return new Response('<p>rendered</p>', { headers: { 'content-type': 'text/html' } });
		} };`;
		const report = await checkCrawl(
			buildOutputSite(fixture([RENDERED_COND], chatty)),
			plan({ cases: [functionCase('/ontology/a?cond=c1'), functionCase('/ontology/a?cond=c2')] }),
		);
		expect(report.cases[0]).toMatchObject({ coldStarts: 1, coldStartLogLines: 1, logLines: 0, serviceCalls: [] });
		expect(report.cases[1]).toMatchObject({ coldStarts: 0, logLines: 1 });
		expect(report.failures).toEqual([
			expect.stringContaining('/ontology/a?cond=c2: 1 database call(s), allowed 0'),
			expect.stringContaining('/ontology/a?cond=c2: wrote 1 log line(s) on a warm request, allowed 0'),
			expect.stringContaining('/ontology/a?cond=c2: called api.example.com'),
			'cold start: 1 database call(s) over 1 instance start(s), allowed 0 each (none in the fixture)',
		]);
	});

	it('holds a case that declares database calls to its own allowance, instance start included', async () => {
		const seeding = `export default { fetch: async (request) => {
			if (request.headers.get('cookie')) await fetch('https://ep-fixture.eu-central-1.aws.neon.tech/sql', { method: 'POST', body: '{}' });
			return new Response('<p>rendered</p>', { headers: { 'content-type': 'text/html' } });
		} };`;
		const withCookie = (databaseCalls: number): CrawlCase => ({
			...functionCase('/ontology/a?cond=c1'),
			cookie: 'session=1',
			databaseCalls,
		});
		const allowed = await checkCrawl(
			buildOutputSite(fixture([RENDERED_COND], seeding)),
			plan({ cases: [withCookie(1)] }),
		);
		expect(allowed.cases[0]).toMatchObject({ coldStarts: 1 });
		expect(allowed.failures).toEqual([]);
		const over = await checkCrawl(buildOutputSite(fixture([RENDERED_COND], seeding)), plan({ cases: [withCookie(0)] }));
		expect(over.failures).toEqual([expect.stringContaining('/ontology/a?cond=c1: 1 database call(s), allowed 0')]);
	});

	it('expects 200 unless a case names another status', async () => {
		const missing = `export default { fetch: async () => new Response('<p>not found</p>', { status: 404 }) };`;
		const site = () => buildOutputSite(fixture([RENDERED_COND], missing));
		const named = await checkCrawl(site(), plan({ cases: [{ ...functionCase('/ontology/a?cond=c1'), status: 404 }] }));
		expect(named.failures).toEqual([]);
		const unnamed = await checkCrawl(site(), plan({ cases: [functionCase('/ontology/a?cond=c1')] }));
		expect(unnamed.failures).toEqual([expect.stringContaining('ended in 404, not 200')]);
	});

	it('reads the addresses a GET form submits to, one per submit button, and never follows them', async () => {
		const form =
			'<form class="settle" method="get" action="/de/ontology/a" data-sveltekit-noscroll="">' +
			'<input type="hidden" name="from" value="strata"/><input type="hidden" name="cond" value="a/x:satisfied"/>' +
			'<button class="b" type="submit" name="cond" value="a/y:unsatisfied">unsatisfied</button>' +
			'<button type="submit">unknown</button><button type="button">help</button></form>' +
			'<form method="post" action="/ontology/a"><button>post</button></form>';
		expect(formAddresses(form, '/de/ontology/a')).toEqual([
			'/de/ontology/a?from=strata&cond=a%2Fx%3Asatisfied&cond=a%2Fy%3Aunsatisfied',
			'/de/ontology/a?from=strata&cond=a%2Fx%3Asatisfied',
		]);

		const files = {
			...FILES,
			'ontology/a.html':
				'<a href="/ontology?id=a&amp;from=strata">atlas</a><form method="get" action="/ontology/a"><button name="cond" value="c1">c1</button></form>',
		};
		const report = await checkCrawl(
			buildOutputSite(fixture([RENDERED_COND], RENDER, files)),
			plan({ allowances: { [`${RECORD_ROUTE}?cond`]: { max: 0, reason: 'conditions are settled by a form' } } }),
		);
		expect(report.failures).toEqual([]);
		expect(report.crawl).toMatchObject({ functionAddresses: 0, forms: { addresses: 1, functionAddresses: 1 } });
		expect(formatCrawlReport(report)).toContain(
			'forms: 1 GET-form addresses in the files read (1 answered by a function), not followed',
		);
	});

	it('names a function family by route and the set of query keys, in any order or repetition', () => {
		expect(functionFamily(RECORD_ROUTE, '/ontology/a?from=x&cond=1&cond=2')).toBe(`${RECORD_ROUTE}?cond&from`);
	});
});
