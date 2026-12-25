import { describe, expect, it } from 'vitest';
import { CRAWLER_CLIENT, type CrawlSite, type SiteAnswer } from '../crawl-regression.ts';
import { limitsFor } from './plan.ts';
import { planted } from './planted.ts';
import { ceilingOf, type WalkPlan, walkFailures, walkSite } from './walk.ts';

const PAGE_SIZE = 20;
const SECTIONS = 10;
const ITEM = '/items/[item]';

type Links = (address: URL) => string[];

/** A list of `items` in pages, a file for each section and a rendered page for each item. */
function navigation(items: number, extra: Partial<Record<'list' | 'section' | 'item', Links>> = {}): CrawlSite {
	const pages = Math.ceil(items / PAGE_SIZE);
	const answer = (over: Partial<SiteAnswer>, links: string[]): SiteAnswer => ({
		answeredBy: 'file',
		target: null,
		status: 200,
		location: null,
		contentType: 'text/html',
		headers: {},
		body: links.map((link) => `<a href="${link.replaceAll('&', '&amp;')}">x</a>`).join(''),
		bytes: 0,
		serviceCalls: [],
		coldStart: false,
		logLines: 0,
		...over,
	});
	return {
		async answer(address) {
			const url = new URL(address, 'http://walk.local');
			const [, kind, at] = url.pathname.split('/');
			if (kind === 'list') {
				const page = Number(url.searchParams.get('page') ?? 1);
				const links = Array.from(
					{ length: Math.max(0, Math.min(PAGE_SIZE, items - (page - 1) * PAGE_SIZE)) },
					(_, n) => `/items/${(page - 1) * PAGE_SIZE + n}`,
				);
				if (page < pages) links.push(`/list?page=${page + 1}`);
				links.push('/', 'https://elsewhere.example/');
				return answer({ answeredBy: 'function', target: '/list' }, [...links, ...(extra.list?.(url) ?? [])]);
			}
			if (kind === 'items')
				return answer({ answeredBy: 'function', target: ITEM }, [
					'/list',
					`/section/${Number(at) % SECTIONS}?from=${at}`,
					...(extra.item?.(url) ?? []),
				]);
			if (kind === 'section') return answer({ target: `section/${at}.html` }, ['/', ...(extra.section?.(url) ?? [])]);
			return answer({ target: 'index.html' }, [
				'/list',
				...Array.from({ length: SECTIONS }, (_, section) => `/section/${section}`),
			]);
		},
	};
}

function plan(posts: number, over: Partial<WalkPlan> = {}): WalkPlan {
	const pages = Math.ceil(posts / PAGE_SIZE);
	return {
		starts: ['/'],
		client: CRAWLER_CLIENT,
		limits: { maxAddresses: 60_000, maxAddressesPerFile: posts, maxFunctionRuns: 100 + 2 * posts, maxDepth: pages + 2 },
		languages: 1,
		posts,
		ceilings: {
			[`${ITEM}?`]: { fixed: 0, perPost: 1, reason: 'one page an item' },
			'/list?page': { fixed: pages, reason: 'the pages of the list' },
		},
		...over,
	};
}

describe('a walk over a synthetic navigation set', () => {
	it.each([
		['normal', 200],
		['large', 20_000],
	])('asks for each address of the %s set once and ends', async (_, items) => {
		const report = await walkSite(navigation(items), plan(items));
		const pages = items / PAGE_SIZE;
		expect(report).toMatchObject({
			requests: 1 + 2 * SECTIONS - SECTIONS + items + pages + items,
			functionRuns: items + pages,
			files: 1 + SECTIONS + items,
			distinctFiles: 1 + SECTIONS,
			truncated: null,
		});
		expect(walkFailures(report, plan(items))).toEqual([]);
	});

	it('counts an address it is told not to ask for, and does not follow it', async () => {
		const report = await walkSite(navigation(200), plan(200, { unasked: /^\/items\// }));
		expect(report).toMatchObject({ unasked: 200, functionRuns: 10, files: 11 });
	});

	it('names a page that failed, because its links were not read', async () => {
		const site = navigation(20);
		const failing: CrawlSite = {
			async answer(address, ...asked) {
				const answer = await site.answer(address, ...asked);
				return address === '/items/7' ? { ...answer, status: 503, body: '' } : answer;
			},
		};
		const report = await walkSite(failing, plan(20));
		expect(walkFailures(report, plan(20))).toEqual([
			'crawler, 20 posts: /items/7 answered 503, so its links were not walked',
		]);
	});
});

describe('a planted regression', () => {
	const ITEMS = 200;
	const failuresOf = async (extra: Parameters<typeof navigation>[1], over: Partial<WalkPlan> = {}) => {
		const report = await walkSite(navigation(ITEMS, extra), plan(ITEMS, over));
		return { report, failures: walkFailures(report, plan(ITEMS, over)) };
	};

	it('without an end is stopped at the depth limit', async () => {
		const { failures } = await failuresOf({
			list: (url) => [`/list?page=${Number(url.searchParams.get('page') ?? 1) + 1}`],
		});
		expect(failures[0]).toMatch(/the walk was cut short: stopped at depth 12/);
	});

	it('that combines filters is stopped at the run limit', async () => {
		const { report, failures } = await failuresOf({
			item: (url) =>
				Array.from({ length: 12 }, (_, filter) => {
					const chosen = new Set(url.searchParams.getAll('f'));
					chosen.add(String(filter));
					return `${url.pathname}?${[...chosen].map((value) => `f=${value}`).join('&')}`;
				}),
		});
		expect(report.functionRuns).toBe(500);
		expect(failures[0]).toMatch(/stopped at 500 function runs/);
	});

	it('that adds one rendered address an item is over a ceiling or undeclared', async () => {
		const { report, failures } = await failuresOf({ item: ({ pathname }) => [`${pathname}?print=1`] });
		expect(report).toMatchObject({ functionRuns: 410, truncated: null });
		expect(failures).toEqual([
			`crawler, 200 posts: 200 function run(s) of ${ITEM}?print, not declared, e.g. /items/0?print=1 linked from /items/0`,
		]);
	});

	it('that asks for a file under many queries is over the addresses a file may have', async () => {
		const over = { limits: { ...plan(ITEMS).limits, maxAddressesPerFile: 25 } };
		expect((await failuresOf({}, over)).failures).toEqual([]);
		const { failures } = await failuresOf(
			{ section: ({ pathname }) => Array.from({ length: 20 }, (_, n) => `${pathname}?view=${n}`) },
			over,
		);
		expect(failures).toEqual(['crawler, 200 posts: 411 addresses for 11 files, 37.4 each, ceiling 25']);
	});

	it('changes only the pages it is planted in', async () => {
		const file: SiteAnswer = await navigation(1).answer('/', CRAWLER_CLIENT, true);
		const site = planted(
			{ answer: async (address) => ({ ...file, target: address === '/docs/a' ? 'docs/a.html' : 'index.html' }) },
			'sign-in-links',
		);
		expect((await site.answer('/docs/a', CRAWLER_CLIENT, true)).body).toContain('/auth/login?returnTo=%2Fdocs%2Fa');
		expect((await site.answer('/', CRAWLER_CLIENT, true)).body).toBe(file.body);
	});
});

describe('the ceiling of a function family', () => {
	it('is one address a language for a plain route and has to be declared for any other', () => {
		const three = plan(10, { languages: 3 });
		expect(ceilingOf(three, '/[[locale=locale]]/(public)/feedback?')).toBe(3);
		expect(ceilingOf(three, '/[[locale=locale]]/(public)/feedback?from')).toBeNull();
		expect(ceilingOf(three, '/[[locale=locale]]/(public)/blog/[slug]?')).toBeNull();
		expect(ceilingOf(three, `${ITEM}?`)).toBe(10);
	});

	it('leaves room for the posts of a walk and little more', () => {
		expect(limitsFor(400).maxFunctionRuns - limitsFor(40).maxFunctionRuns).toBe(8 * 360);
	});
});
