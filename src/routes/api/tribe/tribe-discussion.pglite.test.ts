import type { PGlite } from '@electric-sql/pglite';
import type { RequestEvent } from '@sveltejs/kit';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { user } from '#lib/server/db/schema/auth/_better-auth.ts';
import { tribe, tribeFollow, tribeMember, tribePost, tribeRating } from '#lib/server/db/schema/tribe/index.ts';
import { costsOfScreen, type SentStatement } from '#lib/server/perf/statement-cost.fixtures.ts';
import { makeUser } from '#lib/server/test/fixtures.ts';
import { countedAndActual } from '#lib/server/tribe/discussion/discussion.fixture.ts';
import { type PublicTribePost, TRIBE_POST_EDIT_WINDOW_MS, TRIBE_POSTS_PER_PAGE } from '#lib/tribe/discussion.ts';

let testClient: PGlite;
const sent: SentStatement[] = [];
const allowance = vi.hoisted(() => ({ isSpent: false, asked: [] as string[] }));
const afterwards = vi.hoisted(() => ({ work: [] as (() => Promise<unknown>)[], sendNotification: vi.fn() }));

vi.mock('#lib/server/db/index.ts', async () => {
	const { createTestDb } = await import('#lib/server/test/db.ts');
	const { db, client } = await createTestDb({
		logger: { logQuery: (query, params) => sent.push({ query, params }) },
	});
	testClient = client;
	return { db };
});
vi.mock('#lib/server/tribe/registered-seed-types.ts', async () => ({
	registeredSeedTypes: (await import('#lib/server/tribe/discussion/discussion.fixture.ts')).testSeedTypes,
}));
vi.mock('#lib/server/notifications/index.ts', () => ({ sendNotification: afterwards.sendNotification }));
vi.mock('#lib/server/platform/index.ts', async (original) => ({
	...(await original<typeof import('#lib/server/platform/index.ts')>()),
	deferAfterResponse: (_label: string, work: () => Promise<unknown>) => afterwards.work.push(work),
}));
vi.mock('#lib/server/http/rate-limit.ts', async (original) => ({
	...(await original<typeof import('#lib/server/http/rate-limit.ts')>()),
	createLimiter: (prefix: string) => ({
		limit: async (id: string) => {
			allowance.asked.push(`${prefix} ${id}`);
			return { success: !allowance.isSpent, reset: Date.now() + 60_000 };
		},
	}),
}));

const { db } = await import('#lib/server/db/index.ts');
const opening = await import('./+server.ts');
const counts = await import('./counts/+server.ts');
const posts = await import('./posts/+server.ts');
const onePost = await import('./posts/[id]/+server.ts');
const membership = await import('./membership/+server.ts');

const SEED = { type: 'pattern', id: 'comments' };
const ABOUT_SEED = `type=${SEED.type}&id=${SEED.id}`;
const ADA = makeUser({ id: 'ada-author', name: 'Ada' });
const BEN = makeUser({ id: 'ben-reader', name: 'Ben' });
type Caller = typeof ADA | null;

interface Answer {
	status: number;
	headers: Record<string, string>;
	data: ReturnType<typeof JSON.parse>;
	error?: { code: string };
}

async function ask(
	handler: unknown,
	{ as, query = '', body, id }: { as: Caller; query?: string; body?: unknown; id?: string },
): Promise<Answer> {
	const headers: Record<string, string> = {};
	const url = new URL(`https://www.v10r.test/api/tribe?${query}`);
	const response: Response = await (handler as (event: RequestEvent) => Promise<Response>)({
		url,
		params: { id },
		request: new Request(url, body === undefined ? {} : { method: 'POST', body: JSON.stringify(body) }),
		locals: { user: as, session: as && { id: 'ses' }, locale: 'en', clientIp: crypto.randomUUID() },
		setHeaders: (set: Record<string, string>) => Object.assign(headers, set),
	} as unknown as RequestEvent);
	const text = await response.text();
	return { status: response.status, headers, ...(text ? JSON.parse(text) : {}) };
}

const SAME_NONCE = 'aaaa-bbbb';
const write = (as: Caller, body = 'Hello', clientNonce: string = crypto.randomUUID(), seed = SEED) =>
	ask(posts.POST, { as, body: { seed, body, clientNonce } });
const open = (as: Caller, query = ABOUT_SEED) => ask(opening.GET, { as, query });
const list = (as: Caller, query = ABOUT_SEED) => ask(posts.GET, { as, query });
const moderate = (id: string, status: 'hidden' | 'removed') =>
	db.transaction(async (tx) => {
		await tx.update(tribePost).set({ status }).where(eq(tribePost.id, id));
		await tx.update(tribe).set({ postCount: sql`${tribe.postCount} - 1` });
	});

async function finishDeferredWork() {
	for (const work of afterwards.work.splice(0)) await work();
}

async function expectCounts(memberCount: number, postCount: number) {
	const expected = { memberCount, postCount };
	expect(await countedAndActual(db)).toEqual([{ seedId: SEED.id, counted: expected, actual: expected }]);
}

afterAll(async () => {
	await testClient?.close();
});

beforeEach(async () => {
	allowance.isSpent = false;
	allowance.asked = [];
	afterwards.work = [];
	afterwards.sendNotification.mockReset();
	for (const table of [tribeFollow, tribeRating, tribePost, tribeMember, tribe, user]) await db.delete(table);
	await db.insert(user).values([ADA, BEN]);
});

describe('a seed without a tribe', () => {
	it('answers an empty opening, list and count, and writes nothing', async () => {
		const from = sent.length;
		expect((await open(null)).data).toEqual({
			summary: null,
			viewer: null,
			discussion: { posts: [], nextCursor: null },
		});
		expect((await open(ADA)).data.viewer).toEqual({ isMember: false, isFollowing: false, stars: null, ageVote: null });
		expect((await list(null)).data).toEqual({ posts: [], nextCursor: null });
		expect((await ask(counts.GET, { as: null, query: ABOUT_SEED })).data).toEqual({});
		expect(sent.slice(from).filter(({ query }) => !/^select /i.test(query))).toEqual([]);
		expect(await db.select().from(tribe)).toEqual([]);
	});

	it('cannot be joined, and leaving it changes nothing', async () => {
		expect(await ask(membership.POST, { as: ADA, body: { seed: SEED } })).toMatchObject({
			status: 404,
			error: { code: 'tribe_not_open' },
		});
		expect((await ask(membership.DELETE, { as: ADA, body: { seed: SEED } })).status).toBe(204);
		expect(await db.select().from(tribe)).toEqual([]);
	});

	it('gets its tribe, its first member and the post from the first comment', async () => {
		const written = await write(ADA, 'First words');
		expect(written).toMatchObject({ status: 201, data: { body: 'First words', authorName: 'Ada', isOwn: true } });
		expect(written.data).not.toHaveProperty('authorId');
		await expectCounts(1, 1);
		expect((await open(ADA)).data).toMatchObject({
			summary: { memberCount: 1, postCount: 1, averageStars: null },
			viewer: { isMember: true },
			discussion: { posts: [written.data] },
		});
	});

	it('stays without a tribe when any part of the first comment fails', async () => {
		await testClient.exec(`
			CREATE FUNCTION refuse_counting() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'no'; END $$;
			CREATE TRIGGER refuse BEFORE UPDATE OF post_count ON tribe.tribe FOR EACH ROW
				WHEN (NEW.post_count > OLD.post_count) EXECUTE FUNCTION refuse_counting();
		`);
		try {
			await expect(write(ADA)).rejects.toThrow();
			for (const table of [tribe, tribeMember, tribePost]) expect(await db.select().from(table)).toEqual([]);
		} finally {
			await testClient.exec('DROP TRIGGER refuse ON tribe.tribe; DROP FUNCTION refuse_counting();');
		}
	});
});

describe('a repeated request', () => {
	it('answers the first post again and counts it once, also after the author left', async () => {
		const first = await write(ADA, 'Once', SAME_NONCE);
		await ask(membership.DELETE, { as: ADA, body: { seed: SEED } });
		expect(await write(ADA, 'Twice', SAME_NONCE)).toMatchObject({ status: 200, data: first.data });
		await expectCounts(0, 1);
	});

	it('does not bring a deleted post back', async () => {
		const { data } = await write(ADA, 'Once', SAME_NONCE);
		await ask(onePost.DELETE, { as: ADA, id: data.id });
		expect(await write(ADA, 'Once', SAME_NONCE)).toMatchObject({ status: 404, error: { code: 'post_not_found' } });
		await expectCounts(1, 0);
	});

	it('leaves the same nonce free for another person', async () => {
		await write(ADA, 'Hello', SAME_NONCE);
		expect((await write(BEN, 'Hello', SAME_NONCE)).status).toBe(201);
		await expectCounts(2, 2);
	});
});

describe('membership', () => {
	it('counts one person once, however often they join or leave', async () => {
		await write(ADA);
		for (const _ of [1, 2]) await ask(membership.POST, { as: BEN, body: { seed: SEED } });
		await expectCounts(2, 1);
		for (const _ of [1, 2]) await ask(membership.DELETE, { as: BEN, body: { seed: SEED } });
		await expectCounts(1, 1);
		expect((await open(BEN)).data.viewer.isMember).toBe(false);
	});

	it('is shown beside what the reader did elsewhere in the tribe, and never to someone else', async () => {
		await write(ADA);
		const [{ id: tribeId }] = await db.select().from(tribe);
		await db.insert(tribeFollow).values({ tribeId, userId: BEN.id });
		await db.insert(tribeRating).values({ id: 'trt_ben', tribeId, userId: BEN.id, stars: 4 });
		await db.update(tribe).set({ ratingCount: 1, ratingTotal: 4 });
		expect((await open(BEN)).data).toMatchObject({
			summary: { ratingCount: 1, averageStars: 4 },
			viewer: { isMember: false, isFollowing: true, stars: 4, ageVote: null },
		});
		expect((await open(ADA)).data.viewer).toMatchObject({ isMember: true, isFollowing: false, stars: null });
		expect((await open(null)).data.viewer).toBeNull();
	});
});

describe('news for followers', () => {
	const notified = () => afterwards.sendNotification.mock.calls.map(([notice]) => notice.userId);

	it('goes out after a new post, not after a repeated one, and again once the follower came back', async () => {
		await write(ADA);
		const [{ id: tribeId }] = await db.select().from(tribe);
		await db.insert(tribeFollow).values({ tribeId, userId: BEN.id });
		await finishDeferredWork();
		expect(notified()).toEqual([BEN.id]);

		await write(ADA, 'Second', SAME_NONCE);
		await finishDeferredWork();
		expect(notified()).toEqual([BEN.id]);

		await open(BEN);
		await finishDeferredWork();
		await write(ADA, 'Second', SAME_NONCE);
		expect(afterwards.work).toEqual([]);

		await write(ADA, 'Third');
		await finishDeferredWork();
		expect(notified()).toEqual([BEN.id, BEN.id]);
	});

	it('is not marked as read by someone signed out or refused, nor for a seed without a tribe', async () => {
		await open(ADA);
		await write(ADA);
		afterwards.work = [];
		await open(null);
		await db.update(tribe).set({ communityAgeLevel: 18 });
		await open(BEN);
		expect(afterwards.work).toEqual([]);
	});
});

describe('changing a post', () => {
	it('lets its author edit it for a while, and marks it as edited', async () => {
		const { data } = await write(ADA);
		const edited = await ask(onePost.PATCH, { as: ADA, id: data.id, body: { body: 'Better words' } });
		expect(edited).toMatchObject({ status: 200, data: { id: data.id, body: 'Better words' } });
		expect(edited.data.editedAt).not.toBeNull();

		await db.update(tribePost).set({ createdAt: new Date(Date.now() - TRIBE_POST_EDIT_WINDOW_MS - 1000) });
		expect(await ask(onePost.PATCH, { as: ADA, id: data.id, body: { body: 'Too late' } })).toMatchObject({
			status: 409,
			error: { code: 'edit_window_over' },
		});
	});

	it('is refused to everyone but the author', async () => {
		const { data } = await write(ADA);
		for (const attempt of [
			ask(onePost.PATCH, { as: BEN, id: data.id, body: { body: 'Mine now' } }),
			ask(onePost.DELETE, { as: BEN, id: data.id }),
		]) {
			expect(await attempt).toMatchObject({ status: 404, error: { code: 'post_not_found' } });
		}
		expect((await list(null)).data.posts).toMatchObject([{ body: 'Hello', editedAt: null }]);
	});

	it('deletes the words and the count, once', async () => {
		const { data } = await write(ADA);
		expect((await ask(onePost.DELETE, { as: ADA, id: data.id })).status).toBe(204);
		expect((await ask(onePost.DELETE, { as: ADA, id: data.id })).status).toBe(404);
		expect((await list(ADA)).data.posts).toEqual([]);
		expect(await db.select({ body: tribePost.body }).from(tribePost)).toEqual([{ body: null }]);
		await expectCounts(1, 0);
	});

	it('leaves a moderated post as it was reported, and does not count its deletion again', async () => {
		const { data } = await write(ADA);
		await moderate(data.id, 'hidden');
		expect(await ask(onePost.PATCH, { as: ADA, id: data.id, body: { body: 'Harmless' } })).toMatchObject({
			status: 409,
			error: { code: 'post_moderated' },
		});
		expect((await ask(onePost.DELETE, { as: ADA, id: data.id })).status).toBe(204);
		await expectCounts(1, 0);
	});
});

describe('reading the discussion', () => {
	it.each(['hidden', 'removed'] as const)('shows the words of a %s post to its author alone', async (status) => {
		const { data } = await write(ADA, 'Rude words');
		await moderate(data.id, status);
		for (const reader of [null, BEN]) {
			expect((await list(reader)).data.posts).toMatchObject([{ id: data.id, body: null, status }]);
		}
		expect((await list(ADA)).data.posts).toMatchObject([{ body: 'Rude words', status, isOwn: true }]);
	});

	async function fillThread(length: number) {
		await write(ADA);
		await testClient.exec(`
			DELETE FROM tribe.post;
			INSERT INTO tribe.post (id, tribe_id, author_id, body, client_nonce, created_at)
				SELECT 'tpo_' || n, (SELECT id FROM tribe.tribe WHERE seed_id = 'comments'), '${ADA.id}', 'x', 'thread-' || n,
					'2026-01-01'::timestamptz + (n / 3) * interval '1 microsecond'
				FROM generate_series(1, ${length}) n;
			ANALYZE;
		`);
	}

	it('pages from the newest post to the oldest without a gap, also between posts of one millisecond', async () => {
		await fillThread(2 * TRIBE_POSTS_PER_PAGE + 5);
		const pages: PublicTribePost[][] = [];
		let cursor: string | null = '';
		while (cursor !== null) {
			const { data } = await list(null, cursor ? `${ABOUT_SEED}&cursor=${cursor}` : ABOUT_SEED);
			pages.push(data.posts);
			cursor = data.nextCursor;
		}
		expect(pages.map(({ length }) => length)).toEqual([TRIBE_POSTS_PER_PAGE, TRIBE_POSTS_PER_PAGE, 5]);
		const expected = await db
			.select({ id: tribePost.id })
			.from(tribePost)
			.orderBy(sql`${tribePost.createdAt} desc, ${tribePost.id} desc`);
		expect(pages.flat().map(({ id }) => id)).toEqual(expected.map(({ id }) => id));
	});

	it('ends without a cursor when the last page is exactly full', async () => {
		await fillThread(TRIBE_POSTS_PER_PAGE);
		expect((await list(null)).data.nextCursor).toBeNull();
	});

	it('refuses a cursor it did not write', async () => {
		await write(ADA);
		expect(await list(null, `${ABOUT_SEED}&cursor=somewhere`)).toMatchObject({
			status: 400,
			error: { code: 'invalid_cursor' },
		});
	});

	it('reads one page of rows in a long thread, in three statements for a whole opening', async () => {
		await fillThread(2000);
		const costs = await costsOfScreen(testClient, sent, () => open(BEN));
		expect(costs).toHaveLength(3);
		for (const { rowsRead } of costs) expect(rowsRead).toBeLessThan(3 * TRIBE_POSTS_PER_PAGE);
	});
});

describe('a seed whose age level withholds it', () => {
	const RESTRICTED = { status: 403, error: { code: 'age_restricted' } };

	it('shows no reader or writer anything once the community raised the level', async () => {
		const { data } = await write(ADA, 'Words for adults');
		await db.update(tribe).set({ communityAgeLevel: 18 });
		const attempts = {
			opening: () => open(null),
			'signed-in opening': () => open(ADA),
			list: () => list(BEN),
			post: () => write(BEN),
			edit: () => ask(onePost.PATCH, { as: ADA, id: data.id, body: { body: 'Changed' } }),
			join: () => ask(membership.POST, { as: BEN, body: { seed: SEED } }),
		};
		for (const [name, attempt] of Object.entries(attempts)) {
			const answer = await attempt();
			expect(answer, name).toMatchObject(RESTRICTED);
			expect(JSON.stringify(answer), name).not.toContain('Words for adults');
		}
		expect(await db.select({ body: tribePost.body }).from(tribePost)).toEqual([{ body: 'Words for adults' }]);
		await expectCounts(1, 1);
	});

	it('still lets a person delete their post and leave', async () => {
		const { data } = await write(ADA);
		await db.update(tribe).set({ communityAgeLevel: 18 });
		expect((await ask(onePost.DELETE, { as: ADA, id: data.id })).status).toBe(204);
		expect((await ask(membership.DELETE, { as: ADA, body: { seed: SEED } })).status).toBe(204);
		await expectCounts(0, 0);
	});

	it('gets no tribe when its author set the level', async () => {
		const seed = { ...SEED, id: 'adults-only' };
		expect(await write(ADA, 'Hello', undefined, seed)).toMatchObject(RESTRICTED);
		expect(await open(null, `type=${seed.type}&id=${seed.id}`)).toMatchObject(RESTRICTED);
		expect(await db.select().from(tribe)).toEqual([]);
	});
});

describe('counts of many seeds', () => {
	it('come from one statement, only for seeds with a tribe, in an answer that everyone may share', async () => {
		await write(ADA);
		await write(ADA, 'Elsewhere', undefined, { ...SEED, id: 'drafts' });
		const from = sent.length;
		const answer = await ask(counts.GET, { as: ADA, query: 'type=pattern&id=comments&id=drafts&id=unopened' });
		expect(answer.data).toEqual({
			comments: { memberCount: 1, postCount: 1 },
			drafts: { memberCount: 1, postCount: 1 },
		});
		expect(sent.length - from).toBe(1);
		expect(answer.headers['Cache-Control']).toMatch(/^public, s-maxage=/);
	});

	it('are refused for more seeds than one page shows', async () => {
		const query = `type=pattern${Array.from({ length: 51 }, (_, n) => `&id=seed-${n}`).join('')}`;
		expect((await ask(counts.GET, { as: null, query })).status).toBe(400);
	});
});

describe('what the tribe routes refuse', () => {
	it('a seed nobody described, a type no app allows and an action that is off', async () => {
		const refusals = [
			['type=pattern&id=nowhere', 404, 'seed_not_found'],
			['type=recipe&id=comments', 400, 'unknown_seed_type'],
			['type=silent&id=comments', 403, 'action_not_enabled'],
			['type=pattern', 400, 'validation_failed'],
		] as const;
		for (const [query, status, code] of refusals) {
			expect(await list(null, query)).toMatchObject({ status, error: { code } });
		}
		expect((await write(ADA, 'Hello', undefined, { ...SEED, id: 'nowhere' })).status).toBe(404);
		expect(await db.select().from(tribe)).toEqual([]);
	});

	it('nothing but the discussion of a seed type that has none', async () => {
		expect((await open(null, 'type=silent&id=comments')).data).toEqual({
			summary: null,
			viewer: null,
			discussion: null,
		});
	});

	const attempts = {
		post: (as: Caller) => write(as),
		edit: (as: Caller) => ask(onePost.PATCH, { as, id: 'tpo_x', body: { body: 'x' } }),
		delete: (as: Caller) => ask(onePost.DELETE, { as, id: 'tpo_x' }),
		join: (as: Caller) => ask(membership.POST, { as, body: { seed: SEED } }),
		leave: (as: Caller) => ask(membership.DELETE, { as, body: { seed: SEED } }),
	};

	it.each(Object.entries(attempts))('to %s signed out or past the limit, before any statement', async (_, attempt) => {
		const from = sent.length;
		expect((await attempt(null)).status).toBe(401);
		expect(allowance.asked).toEqual([]);
		allowance.isSpent = true;
		expect(await attempt(ADA)).toMatchObject({ status: 429, error: { code: 'rate_limited' } });
		expect(allowance.asked).toEqual([expect.stringMatching(new RegExp(`^ratelimit:tribe:\\w+ ${ADA.id}$`))]);
		expect(sent.length).toBe(from);
	});

	it('a body that is no JSON or longer than any post', async () => {
		const oversized = { seed: SEED, body: 'x'.repeat(40_000), clientNonce: SAME_NONCE };
		expect((await ask(posts.POST, { as: ADA, body: oversized })).status).toBe(413);
		expect((await ask(posts.POST, { as: ADA })).status).toBe(400);
	});
});
