import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DbHandle } from '#lib/server/db/index.ts';
import { user } from '#lib/server/db/schema/auth/_better-auth.ts';
import * as authSchema from '#lib/server/db/schema/auth/index.ts';
import * as tribeTables from '#lib/server/db/schema/tribe/index.ts';
import { makeUser } from '#lib/server/test/fixtures.ts';
import { type PostgresServer, startLocalPostgres } from '#lib/server/test/local-postgres.fixture.ts';

const schema = { ...authSchema, ...tribeTables };
const { tribe, tribeMember, tribeRating } = tribeTables;
const held = vi.hoisted(() => ({ db: undefined as unknown }));

vi.mock('#lib/server/db/index.ts', () => ({
	get db() {
		return held.db;
	},
}));

const { eraseTribeParticipation } = await import('#lib/server/tribe/erase-participation.ts');
const { rateSeed, withdrawRating } = await import('./rate-seed.ts');

const seed = { type: 'pattern', id: 'comments' };
const PEOPLE = Array.from({ length: 8 }, (_, index) => `person-${index}`);

let postgres: PostgresServer<typeof schema>;
let db: DbHandle;

beforeAll(async () => {
	postgres = await startLocalPostgres(schema);
	db = postgres.db as unknown as DbHandle;
	held.db = db;
});

afterAll(async () => {
	await postgres?.close();
});

beforeEach(async () => {
	for (const table of [tribeRating, tribeMember, tribe, user]) await db.delete(table);
	await db.insert(user).values(PEOPLE.map((id) => makeUser({ id, email: `${id}@v10r.test` })));
});

async function storedAndCounted() {
	const [stored] = await db
		.select({ count: tribe.ratingCount, total: tribe.ratingTotal, members: tribe.memberCount })
		.from(tribe);
	const [counted] = await db
		.select({
			count: sql<number>`count(*)::int`,
			total: sql<number>`coalesce(sum(${tribeRating.stars}), 0)::int`,
		})
		.from(tribeRating);
	return { stored, counted };
}

describe('rating totals while several connections change them', () => {
	it('match the rows after ratings, changes, withdrawals and an erasure at the same time', async () => {
		for (let round = 0; round < 5; round += 1) {
			await Promise.all(PEOPLE.map((userId, index) => rateSeed({ seed, userId, stars: 1 + (index % 5) })));
			await Promise.all([
				rateSeed({ seed, userId: PEOPLE[0], stars: 5 }),
				rateSeed({ seed, userId: PEOPLE[0], stars: 2, critique: 'Second thought' }),
				rateSeed({ seed, userId: PEOPLE[1], stars: 4 }),
				withdrawRating({ seed, userId: PEOPLE[1] }),
				withdrawRating({ seed, userId: PEOPLE[2] }),
				withdrawRating({ seed, userId: PEOPLE[2] }),
				db.transaction((tx) => eraseTribeParticipation(tx, PEOPLE[3])),
				rateSeed({ seed, userId: PEOPLE[4], stars: 3 }),
			]);
			const { stored, counted } = await storedAndCounted();
			expect(stored).toMatchObject(counted);
			expect(counted.count).toBeGreaterThanOrEqual(PEOPLE.length - 3);
			expect(await db.$count(tribe)).toBe(1);
		}
	});

	it('drift once a change of one rating reads the old stars before it holds the tribe', async () => {
		await rateSeed({ seed, userId: PEOPLE[0], stars: 1 });
		const bothRead = Promise.withResolvers<void>();
		let readers = 0;
		const changeWithoutLock = (stars: number) =>
			db.transaction(async (tx) => {
				const own = eq(tribeRating.userId, PEOPLE[0]);
				const [old] = await tx.select({ stars: tribeRating.stars }).from(tribeRating).where(own);
				readers += 1;
				if (readers === 2) bothRead.resolve();
				await bothRead.promise;
				await tx.update(tribeRating).set({ stars }).where(own);
				await tx.update(tribe).set({ ratingTotal: sql`${tribe.ratingTotal} + ${stars - old.stars}` });
			});
		await Promise.allSettled([changeWithoutLock(3), changeWithoutLock(2)]);
		const { stored, counted } = await storedAndCounted();
		expect(stored.total).not.toBe(counted.total);
	});
});
