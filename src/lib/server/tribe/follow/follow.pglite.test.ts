import type { PGlite } from '@electric-sql/pglite';
import { and, eq, sql } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { UNPROVEN_AGE_LEVEL } from '#lib/server/age-gate/index.ts';
import { user } from '#lib/server/db/schema/auth/_better-auth.ts';
import { userPreferences } from '#lib/server/db/schema/personalization/user-preferences.ts';
import { tribe, tribeFollow, tribeMember } from '#lib/server/db/schema/tribe/index.ts';
import { makeUser } from '#lib/server/test/fixtures.ts';
import type { TribeAction } from '#lib/tribe/action.ts';
import type { AgeLevel } from '#lib/tribe/age.ts';
import { TRIBES_PER_ACCOUNT_PAGE } from '#lib/tribe/follow.ts';
import { tribeHash } from '#lib/tribe/seed.ts';

let testClient: PGlite;
const sendNotification = vi.hoisted(() => vi.fn());

vi.mock('#lib/server/db/index.ts', async () => {
	const { createTestDb } = await import('#lib/server/test/db.ts');
	const { db, client } = await createTestDb();
	testClient = client;
	return { db };
});
vi.mock('#lib/server/notifications/index.ts', () => ({ sendNotification }));

const { db } = await import('#lib/server/db/index.ts');
const { joinTribe, openTribe } = await import('../open-tribe.ts');
const { createSeedTypes } = await import('../seed-types.ts');
const { announceTribePost, listJoinedTribes, NOTICES_PER_POST, recordTribeVisit, setTribeFollow } = await import(
	'./index.ts'
);

const READER = 'reader-one';
const AUTHOR = 'author-two';
const SEED = { type: 'pattern', id: 'comments' };
const reader = { userId: READER, locale: 'en', highestAdmitted: UNPROVEN_AGE_LEVEL as AgeLevel };

const onlyFollow: TribeAction[] = ['follow'];

function patterns({ gone = [] as string[], authorAgeLevel = 0 as AgeLevel, actions = onlyFollow } = {}) {
	return createSeedTypes([
		{
			type: 'pattern',
			actions,
			describe: async (ids, locale) =>
				new Map(
					ids
						.filter((id) => !gone.includes(id))
						.map((id) => [id, { title: `${id} ${locale}`, href: `/patterns/${id}`, authorId: null, authorAgeLevel }]),
				),
		},
	]);
}

async function joinWithNews(seedId: string, userId = READER, minutesAgo = 0): Promise<string> {
	const tribeId = await openTribe(db, { type: 'pattern', id: seedId });
	await joinTribe(db, tribeId, userId);
	const activity = sql`now() - ${minutesAgo} * interval '1 minute'`;
	await db.update(tribe).set({ lastActivityAt: activity }).where(eq(tribe.id, tribeId));
	await db
		.update(tribeMember)
		.set({ lastVisitedAt: sql`now() - interval '1 day'` })
		.where(and(eq(tribeMember.tribeId, tribeId), eq(tribeMember.userId, userId)));
	return tribeId;
}

const notified = () => sendNotification.mock.calls.map(([notice]) => notice.userId).sort();

afterAll(async () => {
	await testClient?.close();
});

beforeEach(async () => {
	sendNotification.mockReset().mockResolvedValue({});
	for (const table of [tribeFollow, tribeMember, tribe, user]) await db.delete(table);
	await db.insert(user).values([makeUser({ id: READER }), makeUser({ id: AUTHOR })]);
});

describe('following a tribe', () => {
	it('opens the tribe on the first follow, joins nobody, and stores a repeated follow once', async () => {
		await setTribeFollow({ seed: SEED, isFollowing: true }, reader, patterns());
		await setTribeFollow({ seed: SEED, isFollowing: true }, reader, patterns());
		expect(await db.select().from(tribe)).toMatchObject([{ seedId: 'comments', memberCount: 0 }]);
		expect(await db.select().from(tribeFollow)).toHaveLength(1);
	});

	it.each([
		['the seed is gone', patterns({ gone: ['comments'] }), 'seed_not_found'],
		['the app has not switched it on', patterns({ actions: ['rating'] }), 'action_not_enabled'],
	])('is refused and stores nothing when %s', async (_case, seedTypes, refusal) => {
		await expect(setTribeFollow({ seed: SEED, isFollowing: true }, reader, seedTypes)).rejects.toMatchObject({
			refusal,
		});
		expect(await db.select().from(tribe)).toEqual([]);
	});

	it('is refused where the age level withholds the seed, while unfollowing still works', async () => {
		await setTribeFollow({ seed: SEED, isFollowing: true }, reader, patterns());
		await db.update(tribe).set({ communityAgeLevel: 18 });
		await expect(setTribeFollow({ seed: SEED, isFollowing: true }, reader, patterns())).rejects.toMatchObject({
			kind: 'age_restricted',
		});
		await setTribeFollow({ seed: SEED, isFollowing: false }, reader, patterns());
		expect(await db.select().from(tribeFollow)).toEqual([]);
	});

	it('ends for a seed that is gone, and touches nobody else', async () => {
		await setTribeFollow({ seed: SEED, isFollowing: true }, reader, patterns());
		await setTribeFollow({ seed: SEED, isFollowing: true }, { ...reader, userId: AUTHOR }, patterns());
		await setTribeFollow({ seed: SEED, isFollowing: false }, reader, createSeedTypes([]));
		expect(await db.select().from(tribeFollow)).toMatchObject([{ userId: AUTHOR }]);
	});

	it('opens no tribe when someone stops following a seed nobody has acted on', async () => {
		await setTribeFollow({ seed: SEED, isFollowing: false }, reader, patterns());
		expect(await db.select().from(tribe)).toEqual([]);
	});
});

describe('the notice a follower gets', () => {
	beforeEach(() => setTribeFollow({ seed: SEED, isFollowing: true }, reader, patterns()));

	it('is sent once for many posts, and again after the next visit', async () => {
		await announceTribePost(SEED, AUTHOR, patterns());
		await announceTribePost(SEED, AUTHOR, patterns());
		expect(sendNotification).toHaveBeenCalledTimes(1);
		await recordTribeVisit(SEED, READER);
		await announceTribePost(SEED, AUTHOR, patterns());
		expect(sendNotification).toHaveBeenCalledTimes(2);
	});

	it('names the seed in the follower’s language and leads to it', async () => {
		await db.insert(userPreferences).values({ userId: READER, locale: 'de' });
		await announceTribePost(SEED, AUTHOR, patterns());
		expect(sendNotification).toHaveBeenCalledWith({
			userId: READER,
			type: 'follow',
			messageKey: 'tribe_follow_notice',
			messageParams: { title: 'comments de' },
			actionUrl: `/patterns/comments${tribeHash(SEED)}`,
		});
	});

	it.each([
		['its author', 18, 0],
		['the community', 0, 18],
	] as const)('names nothing about a seed that %s keeps from some readers', async (_who, authorAgeLevel, communityAgeLevel) => {
		await db.update(tribe).set({ communityAgeLevel });
		await announceTribePost(SEED, AUTHOR, patterns({ authorAgeLevel }));
		expect(sendNotification).toHaveBeenCalledTimes(1);
		expect(JSON.stringify(sendNotification.mock.calls)).not.toContain('comments');
	});

	it('does not go to the person who wrote the post', async () => {
		await announceTribePost(SEED, READER, patterns());
		expect(sendNotification).not.toHaveBeenCalled();
	});

	it('is not sent once following is switched off for the seed type', async () => {
		await announceTribePost(SEED, AUTHOR, patterns({ actions: ['discussion'] }));
		expect(sendNotification).not.toHaveBeenCalled();
	});

	it('is owed again when it could not be stored, and does not hold up the others', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		await db.insert(user).values(makeUser({ id: 'third-one' }));
		await setTribeFollow({ seed: SEED, isFollowing: true }, { ...reader, userId: 'third-one' }, patterns());
		sendNotification.mockImplementation(async ({ userId }) => {
			if (userId === READER) throw new Error('refused');
		});
		await announceTribePost(SEED, AUTHOR, patterns());
		expect(notified()).toEqual([READER, 'third-one']);
		sendNotification.mockReset().mockResolvedValue({});
		await announceTribePost(SEED, AUTHOR, patterns());
		expect(notified()).toEqual([READER]);
	});

	it('goes to a bounded number of followers per post, and to the rest with the next one', async () => {
		const many = Array.from({ length: NOTICES_PER_POST + 4 }, (_, n) => `f${String(n).padStart(7, '0')}`);
		await db.insert(user).values(many.map((id) => makeUser({ id })));
		const [{ id: tribeId }] = await db.select().from(tribe);
		await db.insert(tribeFollow).values(many.map((userId) => ({ tribeId, userId })));
		await announceTribePost(SEED, AUTHOR, patterns());
		expect(sendNotification).toHaveBeenCalledTimes(NOTICES_PER_POST);
		await announceTribePost(SEED, AUTHOR, patterns());
		expect(new Set(notified())).toEqual(new Set([...many, READER]));
	});
});

describe('my tribes', () => {
	it('lists only tribes the person joined, the latest activity first, and says which one has news', async () => {
		await joinWithNews('older', READER, 10);
		await joinWithNews('newer', READER, 1);
		await joinWithNews('foreign', AUTHOR);
		await recordTribeVisit({ type: 'pattern', id: 'older' }, READER);
		await setTribeFollow({ seed: { type: 'pattern', id: 'newer' }, isFollowing: true }, reader, patterns());
		expect(await listJoinedTribes(reader, undefined, patterns())).toMatchObject({
			tribes: [
				{ link: { title: 'newer en', href: '/patterns/newer' }, hasNews: true, isFollowing: true },
				{ link: { title: 'older en' }, hasNews: false, isFollowing: false },
			],
			nextCursor: null,
		});
	});

	it('does not call a member’s own post news', async () => {
		await joinWithNews('comments');
		await announceTribePost(SEED, READER, patterns());
		expect((await listJoinedTribes(reader, undefined, patterns())).tribes).toMatchObject([{ hasNews: false }]);
	});

	it.each([
		['is gone', patterns({ gone: ['comments'] }), 0],
		['has a type the app no longer registers', createSeedTypes([]), 0],
		['is withheld by its author’s age level', patterns({ authorAgeLevel: 18 }), 0],
		['is withheld by the community’s age level', patterns(), 18],
	] as const)('keeps a tribe whose seed %s, without its title or address', async (_case, seedTypes, communityAgeLevel) => {
		await joinWithNews('comments');
		await db.update(tribe).set({ communityAgeLevel });
		const { tribes } = await listJoinedTribes(reader, undefined, seedTypes);
		expect(tribes).toMatchObject([{ seed: SEED, link: null, hasNews: false }]);
	});

	it('shows a seed to a reader whom its age level admits', async () => {
		await joinWithNews('comments');
		const adult = { ...reader, highestAdmitted: 18 as AgeLevel };
		const { tribes } = await listJoinedTribes(adult, undefined, patterns({ authorAgeLevel: 18 }));
		expect(tribes[0].link?.title).toBe('comments en');
	});

	it('walks bounded pages without repeating or losing a tribe, also between equal and sub-millisecond times', async () => {
		const ids = Array.from({ length: TRIBES_PER_ACCOUNT_PAGE * 2 + 3 }, (_, n) => `seed-${n}`);
		for (const id of ids) await joinWithNews(id);
		await db.execute(sql`
			UPDATE tribe.tribe SET last_activity_at =
				timestamptz '2026-12-01 10:00:00.123' + (right(seed_id, 1)::int / 2) * interval '1 microsecond'`);
		const sizes: number[] = [];
		const seen: string[] = [];
		let cursor: string | undefined;
		do {
			const page = await listJoinedTribes(reader, cursor, patterns());
			sizes.push(page.tribes.length);
			seen.push(...page.tribes.map(({ seed }) => seed.id));
			cursor = page.nextCursor ?? undefined;
		} while (cursor);
		expect(sizes).toEqual([TRIBES_PER_ACCOUNT_PAGE, TRIBES_PER_ACCOUNT_PAGE, 3]);
		expect(seen.toSorted()).toEqual(ids.toSorted());
	});

	it.each([
		'bm90LWpzb24',
		Buffer.from('["99999999999999999","x"]').toString('base64url'),
		'%%',
	])('reads a forged cursor (%s) as the first page', async (cursor) => {
		await joinWithNews('comments');
		expect((await listJoinedTribes(reader, cursor, patterns())).tribes).toHaveLength(1);
	});
});

describe('a visit', () => {
	it('writes nothing for a tribe without news, and nothing where no tribe is open', async () => {
		await joinWithNews('comments');
		await recordTribeVisit(SEED, READER);
		const before = await db.select().from(tribeMember);
		await recordTribeVisit(SEED, READER);
		await recordTribeVisit({ type: 'pattern', id: 'unopened' }, READER);
		expect(await db.select().from(tribeMember)).toEqual(before);
		expect(await db.select().from(tribe)).toHaveLength(1);
	});
});
