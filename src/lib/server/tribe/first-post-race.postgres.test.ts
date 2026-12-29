import { and, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createId } from '#lib/server/db/id.ts';
import type { DbHandle } from '#lib/server/db/index.ts';
import { user } from '#lib/server/db/schema/auth/_better-auth.ts';
import * as authSchema from '#lib/server/db/schema/auth/index.ts';
import * as tribeTables from '#lib/server/db/schema/tribe/index.ts';
import { makeUser } from '#lib/server/test/fixtures.ts';
import { type PostgresServer, startLocalPostgres } from '#lib/server/test/local-postgres.fixture.ts';
import type { TribeSeed } from '#lib/tribe/seed.ts';
import { writeFirstPost } from './first-post.fixture.ts';
import { openTribe } from './open-tribe.ts';

const schema = { ...authSchema, ...tribeTables };
const { tribe, tribeMember, tribePost } = tribeTables;

const SEED = { type: 'pattern', id: 'comments' };
const ADA = 'ada-first';
const BEN = 'ben-first';

let postgres: PostgresServer<typeof schema>;
let db: DbHandle;

beforeAll(async () => {
	postgres = await startLocalPostgres(schema);
	db = postgres.db as unknown as DbHandle;
	await db.insert(user).values([makeUser({ id: ADA }), makeUser({ id: BEN })]);
});

afterAll(async () => {
	await postgres?.close();
});

beforeEach(async () => {
	await db.delete(tribePost);
	await db.delete(tribeMember);
	await db.delete(tribe);
});

async function backendPid(tx: DbHandle): Promise<number> {
	const { rows } = await tx.execute<{ pid: number }>(sql`SELECT pg_backend_pid() AS pid`);
	return rows[0].pid;
}

async function postAtTheSameMoment(
	tribeFor: (tx: DbHandle, seed: TribeSeed) => Promise<string>,
	secondReached: (pid: number) => Promise<void>,
) {
	const firstWritten = Promise.withResolvers<void>();
	const secondStarted = Promise.withResolvers<number>();
	const first = db.transaction(async (tx) => {
		await writeFirstPost(tx, SEED, ADA, tribeFor);
		firstWritten.resolve();
		await secondReached(await secondStarted.promise);
	});
	first.catch(firstWritten.reject);
	await firstWritten.promise;
	const second = db.transaction(async (tx) => {
		secondStarted.resolve(await backendPid(tx));
		await writeFirstPost(tx, SEED, BEN, tribeFor);
	});
	second.catch(secondStarted.reject);
	await Promise.all([first, second]);
}

describe('two people post first on the same seed over two connections', () => {
	it('opens one tribe that holds both people and both posts', async () => {
		await postAtTheSameMoment(openTribe, postgres.untilWaitingForLock);

		const tribes = await db.select().from(tribe);
		expect(tribes).toMatchObject([{ seedType: SEED.type, seedId: SEED.id, memberCount: 2, postCount: 2 }]);
		const posts = await db.select().from(tribePost);
		expect(posts.map(({ authorId }) => authorId).sort()).toEqual([ADA, BEN]);
		expect(new Set(posts.map(({ tribeId }) => tribeId))).toEqual(new Set([tribes[0].id]));
	});

	it('opens two tribes once the unique seed constraint is gone and each looks before it inserts', async () => {
		const secondLooked = Promise.withResolvers<void>();
		const lookThenInsert = async (tx: DbHandle, seed: TribeSeed) => {
			const [found] = await tx
				.select({ id: tribe.id })
				.from(tribe)
				.where(and(eq(tribe.seedType, seed.type), eq(tribe.seedId, seed.id)));
			if (found) return found.id;
			const id = createId.tribe();
			await tx.insert(tribe).values({ id, seedType: seed.type, seedId: seed.id });
			return id;
		};
		let lookups = 0;
		await db.execute(sql`DROP INDEX tribe.tribe_seed_uniq`);
		try {
			await postAtTheSameMoment(
				async (tx, seed) => {
					const id = await lookThenInsert(tx, seed);
					lookups += 1;
					if (lookups === 2) secondLooked.resolve();
					return id;
				},
				() => secondLooked.promise,
			);
			expect(await db.select().from(tribe)).toHaveLength(2);
		} finally {
			await db.delete(tribePost);
			await db.delete(tribeMember);
			await db.delete(tribe);
			await db.execute(sql`CREATE UNIQUE INDEX tribe_seed_uniq ON tribe.tribe (seed_type, seed_id)`);
		}
	});
});
