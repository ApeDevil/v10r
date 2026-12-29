import type { PGlite } from '@electric-sql/pglite';
import { eq } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { user } from '#lib/server/db/schema/auth/_better-auth.ts';
import {
	tribe,
	tribeAgeVote,
	tribeDecision,
	tribeFollow,
	tribeMember,
	tribePost,
	tribeRating,
	tribeReport,
} from '#lib/server/db/schema/tribe/index.ts';
import { makeUser } from '#lib/server/test/fixtures.ts';
import { writeFirstPost } from './first-post.fixture.ts';

let testClient: PGlite;

vi.mock('#lib/server/db/index.ts', async () => {
	const { createTestDb } = await import('#lib/server/test/db.ts');
	const { db, client } = await createTestDb();
	testClient = client;
	return { db };
});
vi.mock('#lib/server/graph/retrieval/mutations.ts', () => ({ deleteUserGraph: async () => {} }));
vi.mock('#lib/server/store/index.ts', () => ({ s3: null, BUCKET: '' }));
vi.mock('#lib/server/store/image.ts', () => ({ deleteImagemetaObject: async () => {} }));

const { db } = await import('#lib/server/db/index.ts');
const { collectUserData, deleteUserData } = await import('#lib/server/privacy/index.ts');
const { joinTribe, openTribe } = await import('./open-tribe.ts');

const SEED = { type: 'pattern', id: 'comments' };
const LEAVER = 'leaver-one';
const STAYER = 'stayer-two';

afterAll(async () => {
	await testClient?.close();
});

beforeEach(async () => {
	for (const table of [tribeDecision, tribeReport, tribeRating, tribePost, tribeMember, tribe, user]) {
		await db.delete(table);
	}
	await db.insert(user).values([makeUser({ id: LEAVER }), makeUser({ id: STAYER })]);
});

async function refusedBy(write: Promise<unknown>): Promise<string | undefined> {
	const failure = await write.then(
		() => undefined,
		(error: { cause?: { constraint?: string } }) => error.cause,
	);
	return failure?.constraint;
}

async function openWithBoth(): Promise<string> {
	await db.transaction((tx) => writeFirstPost(tx, SEED, LEAVER, openTribe));
	await db.transaction((tx) => writeFirstPost(tx, SEED, STAYER, openTribe));
	const [{ id }] = await db.select().from(tribe);
	return id;
}

describe('one tribe per seed', () => {
	it('answers the same tribe for a seed that is open, and another for a neighbour', async () => {
		const first = await openTribe(db, SEED);
		expect(await openTribe(db, SEED)).toBe(first);
		expect(await openTribe(db, { ...SEED, id: 'drafts' })).not.toBe(first);
		expect(await refusedBy(db.insert(tribe).values({ id: 'trb_other', seedType: 'pattern', seedId: 'comments' }))).toBe(
			'tribe_seed_uniq',
		);
	});

	it('counts a member once, however often they join', async () => {
		const tribeId = await openTribe(db, SEED);
		expect(await joinTribe(db, tribeId, STAYER)).toEqual({ joined: true });
		expect(await joinTribe(db, tribeId, STAYER)).toEqual({ joined: false });
		expect(await db.select().from(tribe)).toMatchObject([{ memberCount: 1 }]);
	});
});

describe('what the tables refuse', () => {
	it('a second report by one person about the same thing, and a report on a post of another tribe', async () => {
		const tribeId = await openWithBoth();
		const otherTribe = await openTribe(db, { ...SEED, id: 'drafts' });
		const [post] = await db.select().from(tribePost).where(eq(tribePost.authorId, STAYER));
		const report = { tribeId, reporterId: LEAVER, reason: 'spam' } as const;
		await db.insert(tribeReport).values([
			{ ...report, id: 'trp_seed' },
			{ ...report, id: 'trp_post', postId: post.id },
		]);

		expect(await refusedBy(db.insert(tribeReport).values({ ...report, id: 'trp_a' }))).toBe(
			'tribe_report_seed_person_uniq',
		);
		expect(await refusedBy(db.insert(tribeReport).values({ ...report, id: 'trp_b', postId: post.id }))).toBe(
			'tribe_report_post_person_uniq',
		);
		expect(
			await refusedBy(
				db.insert(tribeReport).values({
					...report,
					id: 'trp_c',
					tribeId: otherTribe,
					reporterId: STAYER,
					postId: post.id,
				}),
			),
		).toBe('tribe_report_post_fk');
	});

	it('a second rating by one person, and a vote for an age level that restricts nobody', async () => {
		const tribeId = await openTribe(db, SEED);
		await db.insert(tribeRating).values({ id: 'trt_1', tribeId, userId: STAYER, stars: 5 });
		expect(await refusedBy(db.insert(tribeRating).values({ id: 'trt_2', tribeId, userId: STAYER, stars: 1 }))).toBe(
			'tribe_rating_person_uniq',
		);
		expect(await refusedBy(db.insert(tribeAgeVote).values({ tribeId, userId: STAYER, ageLevel: 0 as never }))).toBe(
			'tribe_age_vote_level',
		);
	});

	it('a deleted post that keeps its words', async () => {
		await openWithBoth();
		expect(await refusedBy(db.update(tribePost).set({ deletedAt: new Date() }))).toBe('tribe_post_body_presence');
		await expect(db.update(tribePost).set({ deletedAt: new Date(), body: null })).resolves.toBeDefined();
	});

	it('a decision that lacks who, why or its target', async () => {
		const tribeId = await openWithBoth();
		const [{ id: postId }] = await db.select().from(tribePost);
		const bySystem = { tribeId, postId, decidedByAttribution: 'system' } as const;
		const byPerson = { tribeId, postId, decidedByAttribution: 'known', decidedBy: STAYER } as const;
		const refused = async (values: typeof tribeDecision.$inferInsert) =>
			refusedBy(db.insert(tribeDecision).values(values));

		expect(await refused({ ...bySystem, id: 'd1', type: 'hide' })).toBe('tribe_decision_why');
		expect(await refused({ ...byPerson, id: 'd2', type: 'restore' })).toBe('tribe_decision_why');
		expect(await refused({ ...bySystem, id: 'd3', type: 'uphold' })).toBe('tribe_decision_person_required');
		expect(await refused({ ...byPerson, id: 'd4', type: 'uphold', decidedBy: null, explanation: 'x' })).toBe(
			'tribe_decision_attribution',
		);
		expect(await refused({ ...bySystem, id: 'd5', type: 'hide', postId: null, reason: 'spam' })).toBe(
			'tribe_decision_target',
		);
		expect(await refused({ ...bySystem, id: 'd6', type: 'age_raise', postId: null })).toBe('tribe_decision_age_level');
		await db.insert(tribeDecision).values([
			{ ...bySystem, id: 'd7', type: 'hide', reason: 'spam' },
			{ ...bySystem, id: 'd8', type: 'age_raise', postId: null, ageLevel: 16 },
			{ ...byPerson, id: 'd9', type: 'restore', explanation: 'On topic after all' },
		]);
		expect(await db.select().from(tribeDecision)).toHaveLength(3);
	});
});

describe('one person leaves with everything they gave', () => {
	async function participate(tribeId: string) {
		const [stayerPost] = await db.select().from(tribePost).where(eq(tribePost.authorId, STAYER));
		const [leaverPost] = await db.select().from(tribePost).where(eq(tribePost.authorId, LEAVER));
		await db.insert(tribeRating).values([
			{ id: 'trt_leaver', tribeId, userId: LEAVER, stars: 1, critique: 'critique of the leaver' },
			{ id: 'trt_stayer', tribeId, userId: STAYER, stars: 4 },
		]);
		await db.update(tribe).set({ ratingCount: 2, ratingTotal: 5 }).where(eq(tribe.id, tribeId));
		await db.insert(tribeAgeVote).values({ tribeId, userId: LEAVER, ageLevel: 12 });
		await db.insert(tribeFollow).values({ tribeId, userId: LEAVER });
		await db.insert(tribeReport).values({
			id: 'trp_leaver',
			tribeId,
			postId: stayerPost.id,
			reporterId: LEAVER,
			reason: 'child_safety',
			note: 'note of the leaver',
		});
		await db.insert(tribeDecision).values([
			{
				id: 'tdc_by_leaver',
				tribeId,
				postId: stayerPost.id,
				type: 'restore',
				decidedBy: LEAVER,
				decidedByAttribution: 'known',
				explanation: 'fine',
			},
			{
				id: 'tdc_about_leaver',
				tribeId,
				postId: leaverPost.id,
				type: 'hide',
				decidedByAttribution: 'system',
				reason: 'spam',
				appeal: 'appeal of the leaver',
				appealedAt: new Date(),
			},
			{
				id: 'tdc_about_critique',
				tribeId,
				ratingId: 'trt_leaver',
				type: 'hide',
				decidedByAttribution: 'system',
				reason: 'spam',
				appeal: 'second appeal of the leaver',
				appealedAt: new Date(),
			},
		]);
	}

	it('reports it all to them, and none of it to someone else', async () => {
		await participate(await openWithBoth());

		const own = (await collectUserData(LEAVER)).tribes.data;
		expect(own).toMatchObject({
			memberships: [{ seedType: SEED.type, seedId: SEED.id }],
			posts: [{ body: `First words of ${LEAVER}` }],
			ratings: [{ stars: 1, critique: 'critique of the leaver' }],
			ageVotes: [{ ageLevel: 12 }],
			follows: [{ seedId: SEED.id }],
			reports: [{ reason: 'child_safety', note: 'note of the leaver' }],
		});
		expect(own?.appeals.map(({ appeal }) => appeal).sort()).toEqual([
			'appeal of the leaver',
			'second appeal of the leaver',
		]);

		const foreign = JSON.stringify((await collectUserData(STAYER)).tribes.data);
		expect(foreign).toContain(`First words of ${STAYER}`);
		expect(foreign).not.toMatch(/leaver/);
	});

	it('erases it, recounts the tribe and keeps the open report without the person', async () => {
		const tribeId = await openWithBoth();
		await participate(tribeId);

		await deleteUserData(LEAVER);

		expect(await db.select().from(tribe)).toMatchObject([
			{ id: tribeId, memberCount: 1, postCount: 1, ratingCount: 1, ratingTotal: 4 },
		]);
		expect(await db.select().from(tribeAgeVote)).toEqual([]);
		expect(await db.select().from(tribeFollow)).toEqual([]);
		expect(await db.select().from(tribeReport)).toMatchObject([
			{ id: 'trp_leaver', reporterId: null, note: null, reason: 'child_safety', status: 'open' },
		]);
		expect(await db.select().from(tribeDecision)).toMatchObject([
			{ id: 'tdc_by_leaver', decidedBy: null, decidedByAttribution: 'erased' },
		]);
		const everything = await Promise.all(
			[tribe, tribeMember, tribePost, tribeRating, tribeReport, tribeDecision].map((table) => db.select().from(table)),
		);
		expect(JSON.stringify(everything)).not.toContain(LEAVER);
	});

	it('leaves neighbouring tribes alone and refuses a delete that skips the recount', async () => {
		await openWithBoth();
		await db.transaction((tx) => writeFirstPost(tx, { ...SEED, id: 'drafts' }, STAYER, openTribe));

		await expect(db.delete(user).where(eq(user.id, LEAVER))).rejects.toThrow();
		await deleteUserData(LEAVER);

		const counts = await db.select({ seedId: tribe.seedId, postCount: tribe.postCount }).from(tribe);
		expect(counts).toHaveLength(2);
		expect(counts.map(({ postCount }) => postCount)).toEqual([1, 1]);
	});
});
