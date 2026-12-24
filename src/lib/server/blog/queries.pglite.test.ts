/**
 * What the blog's two hottest reads move and compute, on the real schema and the real query code.
 *
 * The evidence for two Cost-Efficient Design lenses:
 *
 * - Data movement: the latest-revision read of `listPosts` selects the three columns the list
 *   shows, at the source, so the bodies never cross the database boundary.
 * - Data computation: `searchPublishedRevisions` asks for `ts_headline`, the expensive per-row
 *   output, and the planner evaluates it only for the rows the LIMIT returns, above the sort. A
 *   hand-written "headline after LIMIT" rewrite returns the same rows and moves nothing: the
 *   planner already does it, so the rewrite would be work without a saving. The sort orders by
 *   the selected `rank`, so `ts_rank_cd` runs once per matched row, not again for `ORDER BY`.
 *
 * Plan shapes and bytes are asserted, never timings: PGlite is Postgres in WASM, in memory, so
 * absolute times say nothing about Neon. The shapes carry over; the times do not.
 */
import type { PGlite } from '@electric-sql/pglite';
import { eq, type Logger } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { makeUser } from '#lib/server/test/fixtures.ts';
import { user } from '../db/schema/auth/_better-auth';
import { post, publishedRevision } from '../db/schema/blog';

let testClient: PGlite;
/** Every statement the query code sends, in order, with its parameters. */
const sent: { query: string; params: unknown[] }[] = [];

vi.mock('#lib/server/db/index.ts', async () => {
	const { createTestDb } = await import('#lib/server/test/db.ts');
	const logger: Logger = { logQuery: (query, params) => sent.push({ query, params }) };
	const { db, client } = await createTestDb({ logger });
	testClient = client;
	return { db };
});

const { listPosts, listPublishedPostsForFeed, searchPublishedRevisions } = await import('./queries');
const { db } = await import('#lib/server/db/index.ts');

const OWNER = makeUser({ id: 'blog-cost-owner' });
const POSTS = 40;
const WORDS = ['data', 'movement', 'computation', 'budget', 'request', 'cache', 'render', 'query', 'index', 'plan'];

/** About 600 words of deterministic text; every other post mentions the searched word. */
function body(seed: number, mentions: boolean): string {
	let state = seed + 1;
	const words: string[] = [];
	for (let i = 0; i < 600; i += 1) {
		state = (state * 1103515245 + 12345) % 2147483648;
		words.push(WORDS[state % WORDS.length]);
		if (mentions && i % 97 === 0) words.push('efficiency');
	}
	return words.join(' ');
}

beforeAll(async () => {
	await db.insert(user).values(OWNER);
	const posts = Array.from({ length: POSTS }, (_, i) => ({
		id: `pst-${i}`,
		slug: `post-${i}`,
		authorId: OWNER.id,
		status: 'published' as const,
		publishedAt: new Date(2026, 0, 1 + i),
	}));
	await db.insert(post).values(posts);
	for (const [i, entry] of posts.entries()) {
		for (const n of [0, 1]) {
			const markdown = body(i * 2 + n, i % 2 === 0);
			await testClient.query(
				`INSERT INTO blog.revision (id, post_id, revision_number, title, summary, markdown, rendered_html,
					content_hash, author_id, created_at, search_vector)
				 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10,
					setweight(to_tsvector('english', $4), 'A') || setweight(to_tsvector('english', $5), 'B')
					|| setweight(to_tsvector('english', $6), 'C'))`,
				[
					`rev-${i}-${n}`,
					entry.id,
					n + 1,
					`Post ${i} revision ${n}`,
					`Summary of post ${i}`,
					markdown,
					`<p>${markdown}</p>`,
					`hash-${i}-${n}`,
					OWNER.id,
					new Date(2026, 0, 1 + n),
				],
			);
		}
	}
	await db
		.insert(publishedRevision)
		.values(posts.map((entry, i) => ({ postId: entry.id, locale: 'en', revisionId: `rev-${i}-1` })));
});

afterAll(async () => {
	await testClient?.close();
});

async function statementsOf(work: () => Promise<unknown>) {
	const from = sent.length;
	await work();
	return sent.slice(from);
}

/** Bytes of the rows a statement returns, as Postgres counts them (`octet_length` per row). */
async function bytesReturned(query: string, params: unknown[]): Promise<number> {
	const result = await testClient.query<{ bytes: string }>(
		`SELECT coalesce(sum(octet_length(t::text)), 0) AS bytes FROM (${query}) t`,
		params as never[],
	);
	return Number(result.rows[0].bytes);
}

interface PlanNode {
	'Node Type': string;
	Output?: string[];
	Plans?: PlanNode[];
}

/** The node types from the root down to the first node of `type`, or null when the plan has none. */
function pathTo(node: PlanNode, type: string): PlanNode[] | null {
	if (node['Node Type'] === type) return [node];
	for (const child of node.Plans ?? []) {
		const below = pathTo(child, type);
		if (below) return [node, ...below];
	}
	return null;
}

function computes(node: PlanNode, call: string): boolean {
	return (node.Output ?? []).some((expression) => expression.includes(call));
}

function anyBelowComputes(node: PlanNode, call: string): boolean {
	return computes(node, call) || (node.Plans ?? []).some((child) => anyBelowComputes(child, call));
}

describe('data movement: the latest-revision read of listPosts', () => {
	it('selects the columns the list shows at the source, so the bodies stay in the database', async () => {
		const statements = await statementsOf(() => listPosts({ pageSize: 20 }));
		const latest = statements.find((statement) => /join lateral/i.test(statement.query));
		expect(latest, 'listPosts reads the latest revision through a lateral join').toBeDefined();
		if (!latest) return;
		expect(latest.query).not.toMatch(/"markdown"|"rendered_html"|"search_vector"/);

		const projected = await bytesReturned(latest.query, latest.params);
		// The same rows with every column: what an unprojected read would carry to the function.
		const whole = latest.query
			.replace(/^select .*? from/is, 'select "latest".* from')
			.replace(/lateral \(select .*? from/is, 'lateral (select * from');
		expect(whole).toContain('lateral (select * from');
		const unprojected = await bytesReturned(whole, latest.params);
		expect(projected).toBeGreaterThan(0);
		// About 600 words per body in markdown and again in HTML: an order of magnitude more.
		expect(unprojected / projected).toBeGreaterThan(10);
	});
});

describe('the language a published list shows', () => {
	const later = new Date(2027, 0, 1);

	async function addRevision(postIndex: number, locale: string, title: string, published: boolean) {
		const id = `rev-${postIndex}-${locale}-${published}`;
		await testClient.query(
			`INSERT INTO blog.revision (id, post_id, revision_number, title, markdown, locale, content_hash, author_id, created_at)
			 VALUES ($1, $2, $3, $4, 'body', $5, $1, $6, $7)`,
			[id, `pst-${postIndex}`, published ? 10 : 11, title, locale, OWNER.id, later],
		);
		if (published) {
			await db.insert(publishedRevision).values({ postId: `pst-${postIndex}`, locale, revisionId: id });
		}
	}

	async function headlineOf(postIndex: number, locale?: string) {
		const { items } = await listPosts({ status: 'published', locale, pageSize: POSTS });
		const item = items.find((candidate) => candidate.id === `pst-${postIndex}`);
		return { title: item?.title, locale: item?.locale };
	}

	beforeAll(async () => {
		await addRevision(0, 'de', 'Beitrag 0', true);
		await addRevision(0, 'en', 'Unpublished draft', false);
		await db.delete(publishedRevision).where(eq(publishedRevision.postId, 'pst-1'));
		await addRevision(1, 'de', 'Nur auf Deutsch', true);
	});

	it("shows the reader's language when the post is published in it, whichever was written last", async () => {
		expect(await headlineOf(0, 'en')).toEqual({ title: 'Post 0 revision 1', locale: 'en' });
		expect(await headlineOf(0, 'de')).toEqual({ title: 'Beitrag 0', locale: 'de' });
	});

	it('falls back to English, then to any published language, and says which', async () => {
		expect(await headlineOf(0, 'ru')).toEqual({ title: 'Post 0 revision 1', locale: 'en' });
		expect(await headlineOf(1, 'en')).toEqual({ title: 'Nur auf Deutsch', locale: 'de' });
	});

	it('keeps showing an author the latest revision when no locale is asked for', async () => {
		expect((await headlineOf(1)).title).toBe('Nur auf Deutsch');
	});

	it('gives the feed the English headline', async () => {
		const feed = await listPublishedPostsForFeed(POSTS);
		expect(feed.find((entry) => entry.slug === 'post-0')).toMatchObject({ title: 'Post 0 revision 1', locale: 'en' });
		expect(feed.find((entry) => entry.slug === 'post-1')).toMatchObject({ title: 'Nur auf Deutsch', locale: 'de' });
	});
});

describe('data computation: the expensive output of searchPublishedRevisions', () => {
	it('evaluates ts_headline above the sort, for the rows the LIMIT returns only', async () => {
		const statements = await statementsOf(() => searchPublishedRevisions('efficiency', 'en', 5));
		const search = statements.find((statement) => statement.query.includes('ts_headline'));
		expect(search).toBeDefined();
		if (!search) return;
		const explained = await testClient.query<{ 'QUERY PLAN': [{ Plan: PlanNode }] }>(
			`EXPLAIN (VERBOSE, FORMAT JSON) ${search.query}`,
			search.params as never[],
		);
		const plan = explained.rows[0]['QUERY PLAN'][0].Plan;
		const toSort = pathTo(plan, 'Sort');
		expect(toSort, 'the ranked search sorts').not.toBeNull();
		if (!toSort) return;
		const sort = toSort[toSort.length - 1];
		// Nothing at or below the sort computes the headline: the matched rows are ranked without it.
		expect(anyBelowComputes(sort, 'ts_headline')).toBe(false);
		// A node above the sort does, and the LIMIT is above or at it, so it runs per returned row.
		const above = toSort.slice(0, -1);
		expect(above.some((node) => computes(node, 'ts_headline'))).toBe(true);
		expect(above.some((node) => node['Node Type'] === 'Limit')).toBe(true);
	});

	it('returns the same rows as the hand-written "headline after LIMIT" rewrite, which is therefore no saving', async () => {
		const matched = await testClient.query<{ n: number }>(
			`SELECT count(*)::int AS n FROM blog.revision WHERE search_vector @@ websearch_to_tsquery('english', 'efficiency')`,
		);
		const limit = 5;
		// The fixture matches more rows than it returns, or the limit would decide nothing.
		expect(matched.rows[0].n).toBeGreaterThan(limit);

		const hits = await searchPublishedRevisions('efficiency', 'en', limit);
		const rewrite = await testClient.query<{ postId: string; headline: string }>(
			`WITH q AS (SELECT websearch_to_tsquery('english', 'efficiency') AS q),
			 top AS (
				SELECT r.post_id, r.markdown, ts_rank_cd(r.search_vector, q.q) AS rank
				FROM blog.published_revision p
				JOIN blog.revision r ON r.id = p.revision_id
				JOIN blog.post po ON po.id = p.post_id, q
				WHERE p.locale = 'en' AND po.status = 'published' AND po.deleted_at IS NULL
				  AND r.search_vector @@ q.q
				ORDER BY rank DESC
				LIMIT $1)
			 SELECT top.post_id AS "postId",
				ts_headline('english', top.markdown, q.q, $2) AS headline
			 FROM top, q ORDER BY top.rank DESC`,
			[limit, 'StartSel=\u0002,StopSel=\u0003,MaxFragments=1,MinWords=6,MaxWords=26,ShortWord=2'],
		);
		expect(hits).toHaveLength(limit);
		const byPost = (rows: { postId: string; headline: string }[]) =>
			rows.map((row) => `${row.postId}|${row.headline}`).sort();
		expect(byPost(rewrite.rows)).toEqual(byPost(hits));
	});
});

describe('data computation: the rank of searchPublishedRevisions', () => {
	async function searchStatement(query: string, limit: number) {
		const statements = await statementsOf(() => searchPublishedRevisions(query, 'en', limit));
		const search = statements.find((statement) => statement.query.includes('ts_rank_cd'));
		if (!search) throw new Error('the search sends a ranked statement');
		return search;
	}

	it('computes ts_rank_cd once per matched row, ordering by the selected rank', async () => {
		const search = await searchStatement('efficiency', 5);
		expect(search.query.match(/ts_rank_cd/g)).toHaveLength(1);
		expect(search.query).toMatch(/order by "rank" desc/);
		const explained = await testClient.query<{ 'QUERY PLAN': [{ Plan: PlanNode }] }>(
			`EXPLAIN (VERBOSE, FORMAT JSON) ${search.query}`,
			search.params as never[],
		);
		const toSort = pathTo(explained.rows[0]['QUERY PLAN'][0].Plan, 'Sort');
		expect(toSort).not.toBeNull();
		if (!toSort) return;
		const sort = toSort[toSort.length - 1];
		const ranks = (node: PlanNode) => (node.Output ?? []).filter((expression) => expression.includes('ts_rank_cd'));
		expect(ranks(sort)).toHaveLength(1);
		for (const child of sort.Plans ?? []) expect(ranks(child).length).toBeLessThanOrEqual(1);
	});

	it.each([
		['efficiency', 5],
		['efficiency', 40],
		['revision', 5],
		['"data movement" -budget', 10],
		['the', 5],
		['', 5],
	])('returns the rows of the expression-ordered form for %j, limit %i', async (query, limit) => {
		const search = await searchStatement(query, limit);
		const expressionOrdered = search.query.replace(
			/order by "rank" desc/,
			`order by ${search.query.match(/ts_rank_cd\([^)]*\)\)/)?.[0]} desc`,
		);
		expect(expressionOrdered).not.toBe(search.query);
		const values = (rows: object[]) => rows.map((row) => Object.values(row));
		const selected = await testClient.query<object>(search.query, search.params as never[]);
		const expression = await testClient.query<object>(expressionOrdered, search.params as never[]);
		expect(values(selected.rows)).toEqual(values(expression.rows));
	});
});
