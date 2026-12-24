/**
 * Rows read, bytes returned and statements sent per list screen, at two table sizes. Rows come from the
 * executor's own counts (`EXPLAIN ANALYZE`), never from timings: PGlite's times say nothing about Neon.
 */
import type { PGlite } from '@electric-sql/pglite';
import type { Logger } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

let testClient: PGlite;
const sent: { query: string; params: unknown[] }[] = [];

vi.mock('#lib/server/db/index.ts', async () => {
	const { createTestDb } = await import('#lib/server/test/db.ts');
	const logger: Logger = { logQuery: (query, params) => sent.push({ query, params }) };
	const { db, client } = await createTestDb({ logger });
	testClient = client;
	return { db };
});

const { listPosts, listPublishedPostsForFeed } = await import('#lib/server/blog/queries.ts');
const { listComments } = await import('#lib/server/blog/comments/queries.ts');
const { listFiles } = await import('#lib/server/db/desk/queries.ts');
const { getTopPages } = await import('#lib/server/db/analytics/aggregations.ts');
const { analyticsRollup } = await import('#lib/server/jobs/analytics-rollup.ts');

const OWNER = 'read-growth-owner';
const SMALL = 200;
const LARGE = 2000;
const PAGE = 20;
const TAGS_PER_POST = 3;
const RARE_POSTS = 30;
const PUBLIC_LIST = { status: 'published', locale: 'en', sort: 'published', pageSize: PAGE } as const;

interface PlanNode {
	'Node Type': string;
	'Actual Rows': number;
	'Actual Loops': number;
	'Rows Removed by Filter'?: number;
	'Rows Removed by Index Recheck'?: number;
	Plans?: PlanNode[];
}

interface StatementCost {
	query: string;
	rowsRead: number;
	bytes: number;
}

const TABLE_READS = new Set(['Seq Scan', 'Index Scan', 'Index Only Scan', 'Bitmap Heap Scan']);

function rowsRead(node: PlanNode): number {
	const visited =
		node['Actual Rows'] + (node['Rows Removed by Filter'] ?? 0) + (node['Rows Removed by Index Recheck'] ?? 0);
	const own = TABLE_READS.has(node['Node Type']) ? visited * node['Actual Loops'] : 0;
	return (node.Plans ?? []).reduce((sum, child) => sum + rowsRead(child), own);
}

async function costOfStatement(query: string, params: unknown[]): Promise<StatementCost> {
	const explained = await testClient.query<{ 'QUERY PLAN': [{ Plan: PlanNode }] }>(
		`EXPLAIN (ANALYZE, TIMING OFF, FORMAT JSON) ${query}`,
		params as never[],
	);
	const returned = await testClient.query(query, params as never[]);
	return {
		query,
		rowsRead: rowsRead(explained.rows[0]['QUERY PLAN'][0].Plan),
		bytes: JSON.stringify(returned.rows).length,
	};
}

async function costsOf(screen: () => Promise<unknown>): Promise<StatementCost[]> {
	const from = sent.length;
	await screen();
	const statements = sent.slice(from);
	const costs: StatementCost[] = [];
	for (const { query, params } of statements) costs.push(await costOfStatement(query, params));
	return costs;
}

const isExactTotal = (cost: StatementCost) => /^select count\(\*\)/i.test(cost.query);
const isThreadTotal = (cost: StatementCost) => /count\(\*\)::int/i.test(cost.query);
const isTotal = (cost: StatementCost) => isExactTotal(cost) || isThreadTotal(cost);
const totalBytes = (costs: StatementCost[]) => costs.reduce((sum, cost) => sum + cost.bytes, 0);

async function seed(posts: number, revisionsPerPost = 2) {
	await testClient.exec(`
		DELETE FROM blog.comment; DELETE FROM blog.post; DELETE FROM desk.file;
		INSERT INTO blog.post (id, slug, author_id, domain_id, status, published_at, created_at, updated_at)
			SELECT 'p' || i, 'p' || i, '${OWNER}', CASE WHEN i <= ${RARE_POSTS} THEN 'rare' ELSE 'd' || (i % 2) END, 'published',
				'2026-01-01'::timestamptz + i * interval '1 minute', '2026-01-01'::timestamptz + i * interval '1 minute',
				'2026-01-01'::timestamptz + (i / 7) * interval '1 minute'
			FROM generate_series(1, ${posts}) i;
		INSERT INTO blog.revision (id, post_id, revision_number, title, summary, markdown, rendered_html, content_hash, author_id, created_at)
			SELECT 'r' || i || '-' || n, 'p' || i, n, 'Title ' || i || ' edit ' || n, 'Summary', repeat('body ', 200),
				repeat('body ', 200), 'h', '${OWNER}', '2026-01-01'::timestamptz + n * interval '1 hour'
			FROM generate_series(1, ${posts}) i, generate_series(1, ${revisionsPerPost}) n;
		INSERT INTO blog.published_revision (post_id, locale, revision_id)
			SELECT 'p' || i, 'en', 'r' || i || '-${revisionsPerPost}' FROM generate_series(1, ${posts}) i;
		INSERT INTO blog.post_tag (post_id, tag_id)
			SELECT 'p' || i, 't' || ((i + k) % 10) FROM generate_series(1, ${posts}) i, generate_series(1, ${TAGS_PER_POST}) k;
		INSERT INTO blog.post_tag (post_id, tag_id) SELECT 'p' || i, 'rare' FROM generate_series(1, ${RARE_POSTS}) i;
		INSERT INTO blog.comment (id, post_id, locale, author_id, body, client_nonce, created_at)
			SELECT 'c' || i, 'p1', 'en', '${OWNER}', 'x', 'n' || i, '2026-01-01'::timestamptz + (i / 7) * interval '1 minute'
			FROM generate_series(1, ${posts}) i;
		INSERT INTO desk.file (id, user_id, type, name, created_at, updated_at)
			SELECT 'f' || i, '${OWNER}', 'markdown', 'F' || i, now(), '2026-01-01'::timestamptz + i * interval '1 minute'
			FROM generate_series(1, ${posts}) i;
	`);
	await testClient.exec('ANALYZE');
}

beforeAll(async () => {
	await testClient.exec(`
		INSERT INTO auth."user" (id, name, email, email_verified, created_at, updated_at)
			VALUES ('${OWNER}', 'Owner', 'owner@test.local', false, now(), now());
		INSERT INTO blog.domain (id, slug, name) VALUES ('d0', 'd0', 'D0'), ('d1', 'd1', 'D1'), ('rare', 'rare', 'Rare');
		INSERT INTO blog.tag (id, slug, name) SELECT 't' || i, 't' || i, 'T' || i FROM generate_series(0, 9) i;
		INSERT INTO blog.tag (id, slug, name) VALUES ('rare', 'rare', 'Rare');
	`);
});

afterAll(async () => {
	await testClient?.close();
});

const SCREENS: Record<string, () => Promise<unknown>> = {
	'public post list': () => listPosts(PUBLIC_LIST),
	'public post list, third page': () => listPosts({ ...PUBLIC_LIST, page: 3 }),
	'posts in a rare domain': () => listPosts({ ...PUBLIC_LIST, domainSlug: 'rare' }),
	'admin post list': () => listPosts({ pageSize: PAGE }),
	'admin post list by title': () => listPosts({ pageSize: PAGE, sort: 'title', dir: 'asc' }),
	feed: () => listPublishedPostsForFeed(PAGE),
	'comment thread': () => listComments({ postId: 'p1', locale: 'en', limit: PAGE }),
	'desk files': () => listFiles(OWNER, undefined, 0, PAGE),
};

describe('a list screen over ten times the rows', () => {
	const small: Record<string, StatementCost[]> = {};
	const large: Record<string, StatementCost[]> = {};

	beforeAll(async () => {
		await seed(SMALL);
		for (const [name, screen] of Object.entries(SCREENS)) small[name] = await costsOf(screen);
		await seed(LARGE);
		for (const [name, screen] of Object.entries(SCREENS)) large[name] = await costsOf(screen);
	}, 60_000);

	it.each(Object.keys(SCREENS))('%s sends as many statements and only its exact total reads more rows', (name) => {
		expect(large[name].map((cost) => cost.query)).toEqual(small[name].map((cost) => cost.query));
		const grown = large[name].filter((cost, i) => cost.rowsRead > small[name][i].rowsRead + PAGE);
		expect(grown.filter((cost) => !isTotal(cost))).toEqual([]);
	});

	it.each(Object.keys(SCREENS))('%s returns the bytes of one page', (name) => {
		expect(totalBytes(large[name]) / totalBytes(small[name])).toBeLessThan(1.1);
	});

	it('reads the total and nothing else in proportion to the table', () => {
		const total = (costs: StatementCost[]) => costs.find(isTotal)?.rowsRead ?? 0;
		expect(total(small['public post list'])).toBe(SMALL);
		expect(total(large['public post list'])).toBe(LARGE);
	});

	it('reads the posts at most once for a rare tag', async () => {
		const costs = await costsOf(() => listPosts({ ...PUBLIC_LIST, tagSlug: 'rare' }));
		for (const cost of costs) expect(cost.rowsRead).toBeLessThanOrEqual(LARGE + 2 * RARE_POSTS);
	});

	it('catches an ORDER BY that cannot follow its index', async () => {
		const page = large['public post list'].find((cost) => /limit/i.test(cost.query));
		const statement = sent.find(({ query }) => query === page?.query);
		if (!statement) throw new Error('the public list sends a page statement');
		const withoutNullsLast = statement.query.replace(/ nulls last/i, '');
		expect(withoutNullsLast).not.toBe(statement.query);
		const cost = await costOfStatement(withoutNullsLast, statement.params);
		expect(cost.rowsRead).toBeGreaterThanOrEqual(LARGE);
	});
});

describe('a post edited ten times as often', () => {
	const EDITED_SCREENS: Record<string, () => Promise<unknown>> = {
		'admin post list': SCREENS['admin post list'],
		'admin search': () => listPosts({ pageSize: PAGE, search: 'title 1' }),
	};
	const seldom: Record<string, number[]> = {};
	const often: Record<string, number[]> = {};

	beforeAll(async () => {
		for (const [edits, rows] of [
			[2, seldom],
			[20, often],
		] as const) {
			await seed(SMALL, edits);
			for (const [name, screen] of Object.entries(EDITED_SCREENS)) {
				rows[name] = (await costsOf(screen)).map((cost) => cost.rowsRead);
			}
		}
	}, 30_000);

	it.each(Object.keys(EDITED_SCREENS))('costs the %s the same rows', (name) => {
		expect(often[name]).toEqual(seldom[name]);
	});
});

describe('pages under a filter', () => {
	const PAGES = 5;

	async function idsFrom(where: string, order: string) {
		const rows = await testClient.query<{ id: string }>(
			`SELECT id FROM blog.post p WHERE ${where} ORDER BY ${order} LIMIT ${PAGE * PAGES}`,
		);
		return rows.rows.map((row) => row.id);
	}

	async function idsAcrossPages(options: Parameters<typeof listPosts>[0]) {
		const ids: string[] = [];
		for (let page = 1; page <= PAGES; page += 1) {
			ids.push(...(await listPosts({ ...options, pageSize: PAGE, page })).items.map((item) => item.id));
		}
		return ids;
	}

	beforeAll(async () => {
		await seed(SMALL * 2);
	}, 30_000);

	const newest = 'published_at DESC, id DESC';
	const tagged = (slug: string) =>
		`EXISTS (SELECT 1 FROM blog.post_tag t WHERE t.post_id = p.id AND t.tag_id = '${slug}')`;

	it.each([
		['no filter', PUBLIC_LIST, 'true', newest],
		['a tag', { ...PUBLIC_LIST, tagSlug: 't3' }, tagged('t3'), newest],
		['a domain', { ...PUBLIC_LIST, domainSlug: 'd1' }, `domain_id = 'd1'`, newest],
		[
			'a search in the latest title',
			{ search: 'title 12' },
			`id IN (SELECT post_id FROM blog.revision WHERE title LIKE 'Title 12% edit 2')`,
			'created_at DESC, id DESC',
		],
		['a title only an older revision had', { search: 'edit 1' }, 'false', newest],
		['the updated order, seven posts per date', { sort: 'updated' as const }, 'true', 'updated_at DESC, id DESC'],
	])('join to the unpaged result: %s', async (_name, options, where, order) => {
		expect(await idsAcrossPages(options)).toEqual(await idsFrom(where, order));
	});

	it('show every post once when all share one publication date', async () => {
		await testClient.exec(`UPDATE blog.post SET published_at = '2026-01-01'; ANALYZE blog.post`);
		expect(new Set(await idsAcrossPages(PUBLIC_LIST)).size).toBe(PAGE * PAGES);
	});
});

describe('the top-pages projection', () => {
	it('reads the same rows and answers with the true counts at ten times the events', async () => {
		const day = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
		const screenOver = async (events: number) => {
			await testClient.exec(`
				DELETE FROM analytics.daily_page_stats; DELETE FROM analytics.events; DELETE FROM analytics.sessions;
				INSERT INTO analytics.sessions (id, visitor_id, page_count, entry_path, started_at, human_confirmed_at)
					VALUES ('s1', 'v1', 2, '/a', '${day}T09:00:00Z', '${day}T09:00:00Z');
				INSERT INTO analytics.events (session_id, visitor_id, event_type, path, timestamp)
					SELECT 's1', 'v1', 'pageview', '/p' || (i % 5), '${day}T10:00:00Z' FROM generate_series(1, ${events}) i;
			`);
			await analyticsRollup(day);
			await testClient.exec('ANALYZE');
			const pages = await getTopPages(7);
			const [cost] = await costsOf(() => getTopPages(7));
			return { cost, pageviews: pages.map((page) => Number(page.pageviews)) };
		};

		const few = await screenOver(SMALL);
		const many = await screenOver(LARGE);

		expect(few.pageviews).toEqual(Array(5).fill(SMALL / 5));
		expect(many.pageviews).toEqual(Array(5).fill(LARGE / 5));
		expect(many.cost.rowsRead).toBe(few.cost.rowsRead);
		expect(many.cost.rowsRead).toBe(5);
	});
});
