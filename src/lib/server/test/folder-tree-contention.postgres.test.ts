import { and, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { authSchema, user } from '#lib/server/db/schema/auth/_better-auth.ts';
import { assetFolder } from '#lib/server/db/schema/blog/asset-folder.ts';
import { blogSchema } from '#lib/server/db/schema/blog/schema.ts';
import { isCycleMove, lockFolderTree } from '#lib/server/db/shared/folder-tree.ts';
import { makeUser } from './fixtures';
import { type PostgresServer, startLocalPostgres } from './local-postgres.fixture';

const schema = { authSchema, user, blogSchema, assetFolder };
type Transaction = Parameters<Parameters<PostgresServer<typeof schema>['db']['transaction']>[0]>[0];

const OWNER = 'owner-one';
const OTHER_OWNER = 'other-two';

let postgres: PostgresServer<typeof schema>;

beforeAll(async () => {
	postgres = await startLocalPostgres(schema);
	await postgres.db.insert(user).values([makeUser({ id: OWNER }), makeUser({ id: OTHER_OWNER })]);
});

afterAll(async () => {
	await postgres?.close();
});

beforeEach(async () => {
	await postgres.db.delete(assetFolder);
	await postgres.db.insert(assetFolder).values([
		{ id: 'a', userId: OWNER, name: 'A' },
		{ id: 'b', userId: OWNER, name: 'B' },
		{ id: 'x', userId: OTHER_OWNER, name: 'X' },
		{ id: 'y', userId: OTHER_OWNER, name: 'Y' },
	]);
});

async function backendPid(tx: Transaction): Promise<number> {
	const { rows } = await tx.execute<{ pid: number }>(sql`SELECT pg_backend_pid() AS pid`);
	return rows[0].pid;
}

async function moveUnlessCycle(tx: Transaction, folder: string, target: string, owner: string): Promise<boolean> {
	if (await isCycleMove(tx, assetFolder, folder, target, owner)) return false;
	await tx
		.update(assetFolder)
		.set({ parentId: target })
		.where(and(eq(assetFolder.id, folder), eq(assetFolder.userId, owner)));
	return true;
}

async function parents(owner: string): Promise<Record<string, string | null>> {
	const rows = await postgres.db.select().from(assetFolder).where(eq(assetFolder.userId, owner));
	return Object.fromEntries(rows.map((row) => [row.id, row.parentId]));
}

/** Holds the first transaction open after its move until the second has reached `secondReached`. */
async function overlap(
	first: (tx: Transaction) => Promise<boolean>,
	second: (tx: Transaction) => Promise<boolean>,
	secondReached: (pid: number) => Promise<void>,
) {
	const firstMoved = Promise.withResolvers<void>();
	const secondStarted = Promise.withResolvers<number>();
	const firstMove = postgres.db.transaction(async (tx) => {
		const pid = await backendPid(tx);
		const moved = await first(tx);
		firstMoved.resolve();
		const otherPid = await secondStarted.promise;
		expect(otherPid).not.toBe(pid);
		await secondReached(otherPid);
		return moved;
	});
	firstMove.catch(firstMoved.reject);
	await firstMoved.promise;
	const secondMove = postgres.db.transaction(async (tx) => {
		secondStarted.resolve(await backendPid(tx));
		return second(tx);
	});
	secondMove.catch(secondStarted.reject);
	return Promise.all([firstMove, secondMove]);
}

describe('two opposite folder moves on two connections', () => {
	it('commits a cycle when neither takes the tree lock', async () => {
		const secondMoved = Promise.withResolvers<void>();
		const moved = await overlap(
			(tx) => moveUnlessCycle(tx, 'a', 'b', OWNER),
			async (tx) => {
				const isCycle = await isCycleMove(tx, assetFolder, 'b', 'a', OWNER);
				secondMoved.resolve();
				if (isCycle) return false;
				await tx.update(assetFolder).set({ parentId: 'a' }).where(eq(assetFolder.id, 'b'));
				return true;
			},
			() => secondMoved.promise,
		);

		expect(moved).toEqual([true, true]);
		expect(await parents(OWNER)).toEqual({ a: 'b', b: 'a' });
	});

	it('refuses the later move when both take the tree lock first', async () => {
		const moveUnderLock = (folder: string, target: string) => async (tx: Transaction) => {
			await lockFolderTree(tx, assetFolder, OWNER);
			return moveUnlessCycle(tx, folder, target, OWNER);
		};
		const moved = await overlap(moveUnderLock('a', 'b'), moveUnderLock('b', 'a'), postgres.untilWaitingForLock);

		expect(moved).toEqual([true, false]);
		expect(await parents(OWNER)).toEqual({ a: 'b', b: null });
	});

	it('lets another owner move at the same time', async () => {
		const otherMoved = Promise.withResolvers<void>();
		const moved = await overlap(
			async (tx) => {
				await lockFolderTree(tx, assetFolder, OWNER);
				return moveUnlessCycle(tx, 'a', 'b', OWNER);
			},
			async (tx) => {
				await lockFolderTree(tx, assetFolder, OTHER_OWNER);
				const hasMoved = await moveUnlessCycle(tx, 'x', 'y', OTHER_OWNER);
				otherMoved.resolve();
				return hasMoved;
			},
			() => otherMoved.promise,
		);

		expect(moved).toEqual([true, true]);
		expect(await parents(OTHER_OWNER)).toEqual({ x: 'y', y: null });
	});
});
