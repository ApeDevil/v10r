import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DbHandle } from '#lib/server/db/index.ts';
import { user } from '#lib/server/db/schema/auth/_better-auth.ts';
import * as authSchema from '#lib/server/db/schema/auth/index.ts';
import * as tribeTables from '#lib/server/db/schema/tribe/index.ts';
import { makeUser } from '#lib/server/test/fixtures.ts';
import { type PostgresServer, startLocalPostgres } from '#lib/server/test/local-postgres.fixture.ts';
import { eraseTribeParticipation, lockAccountForErasure } from '../erase-participation.ts';
import { countedAndActual } from './discussion.fixture.ts';
import { createTribePost, deleteOwnTribePost, joinOpenTribe, leaveTribe } from './mutations.ts';

const schema = { ...authSchema, ...tribeTables };
const { tribe, tribeMember, tribePost } = tribeTables;

const connected = vi.hoisted(() => ({ db: undefined as unknown }));
vi.mock('#lib/server/db/index.ts', () => ({
	get db() {
		return connected.db;
	},
}));
vi.mock('../registered-seed-types.ts', async () => ({
	registeredSeedTypes: (await import('./discussion.fixture.ts')).testSeedTypes,
}));

const SEED = { type: 'pattern', id: 'comments' };
const PEOPLE = Array.from({ length: 8 }, (_, n) => ({ id: `person-${n}`, name: `Person ${n}` }));

let postgres: PostgresServer<typeof schema>;
let db: DbHandle;

beforeAll(async () => {
	postgres = await startLocalPostgres(schema);
	db = postgres.db as unknown as DbHandle;
	connected.db = db;
	await db.insert(user).values(PEOPLE.map((person) => makeUser(person)));
});

afterAll(async () => {
	await postgres?.close();
});

beforeEach(async () => {
	await db.delete(tribePost);
	await db.delete(tribeMember);
	await db.delete(tribe);
});

const post = (person: (typeof PEOPLE)[number], clientNonce: string) =>
	createTribePost({ seed: SEED, body: `Words of ${person.name}`, clientNonce }, person, 'en');

const countsOf = (memberCount: number, postCount: number) => [
	{ seedId: SEED.id, counted: { memberCount, postCount }, actual: { memberCount, postCount } },
];

describe('people who write at the same moment over several connections', () => {
	it('open one tribe with every first post and every author in it', async () => {
		await Promise.all(PEOPLE.map((person) => post(person, 'first-post')));
		expect(await countedAndActual(db)).toEqual(countsOf(PEOPLE.length, PEOPLE.length));
	});

	it('get one post for one request that arrives eight times', async () => {
		const answers = await Promise.all(PEOPLE.map(() => post(PEOPLE[0], 'sent-again')));
		expect(new Set(answers.map((answer) => answer.post.id)).size).toBe(1);
		expect(answers.filter(({ isRepeat }) => !isRepeat)).toHaveLength(1);
		expect(await countedAndActual(db)).toEqual(countsOf(1, 1));
	});

	it('keep the counts equal to the rows while others join, leave, delete and erase their account', async () => {
		const written = await Promise.all(PEOPLE.map((person) => post(person, 'first-post')));
		const settled = await Promise.allSettled([
			...PEOPLE.slice(0, 4).map((person) => post(person, 'second-post')),
			...[0, 1, 1, 2].map((n) => deleteOwnTribePost(written[n].post.id, PEOPLE[n].id)),
			leaveTribe(SEED, PEOPLE[5].id),
			leaveTribe(SEED, PEOPLE[5].id),
			joinOpenTribe(SEED, PEOPLE[6].id, 'en'),
			db.transaction((tx) => eraseTribeParticipation(tx, PEOPLE[7].id)),
		]);
		const refusals = settled.flatMap((result) =>
			result.status === 'rejected' ? [result.reason.kind ?? String(result.reason.cause ?? result.reason)] : [],
		);
		expect(refusals).toEqual(['post_not_found']);
		expect(await countedAndActual(db)).toEqual(countsOf(6, 8));
	});

	it('erase an account whose owner is still posting, without a deadlock', async () => {
		const leaver = { id: 'leaver', name: 'Leaver' };
		for (let round = 0; round < 10; round++) {
			await db.insert(user).values(makeUser(leaver));
			await post(leaver, 'first-post');
			const [erased] = await Promise.allSettled([
				db.transaction(async (tx) => {
					await lockAccountForErasure(tx, leaver.id);
					await eraseTribeParticipation(tx, leaver.id);
					await tx.delete(user).where(eq(user.id, leaver.id));
				}),
				...PEOPLE.map((_, n) => post(leaver, `last-words-${n}`)),
			]);
			expect(erased).toMatchObject({ status: 'fulfilled' });
		}
		expect(await db.select().from(tribePost)).toEqual([]);
	});

	it('would show a count that a read followed by a write has lost', async () => {
		await post(PEOPLE[0], 'first-post');
		const bothRead = Promise.withResolvers<void>();
		let reads = 0;
		const joinFromStaleCount = (personId: string) =>
			db.transaction(async (tx) => {
				const [{ id, memberCount }] = await tx.select().from(tribe);
				reads += 1;
				if (reads === 2) bothRead.resolve();
				await bothRead.promise;
				await tx.insert(tribeMember).values({ tribeId: id, userId: personId });
				await tx
					.update(tribe)
					.set({ memberCount: sql`${memberCount + 1}::integer` })
					.where(eq(tribe.id, id));
			});
		await Promise.all([joinFromStaleCount(PEOPLE[1].id), joinFromStaleCount(PEOPLE[2].id)]);
		expect(await countedAndActual(db)).toMatchObject([{ counted: { memberCount: 2 }, actual: { memberCount: 3 } }]);
	});
});
