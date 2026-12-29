import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DbHandle } from '#lib/server/db/index.ts';
import { user } from '#lib/server/db/schema/auth/_better-auth.ts';
import * as authSchema from '#lib/server/db/schema/auth/index.ts';
import * as tribeTables from '#lib/server/db/schema/tribe/index.ts';
import { makeUser } from '#lib/server/test/fixtures.ts';
import { type PostgresServer, startLocalPostgres } from '#lib/server/test/local-postgres.fixture.ts';
import type { TribeSeed } from '#lib/tribe/seed.ts';

const schema = { ...authSchema, ...tribeTables };
const { tribe, tribeDecision, tribeMember, tribePost, tribeReport } = tribeTables;

const race = vi.hoisted(() => ({
	db: undefined as unknown,
	isTribeLocked: true,
	afterContentRead: async () => {},
}));

vi.mock('#lib/server/db/index.ts', () => ({
	get db() {
		return race.db;
	},
}));
vi.mock('../open-tribe.ts', async (original) => {
	const actual = await original<typeof import('../open-tribe.ts')>();
	return {
		...actual,
		openTribe: (tx: DbHandle, seed: TribeSeed) =>
			race.isTribeLocked ? actual.openTribe(tx, seed) : Promise.resolve(TRIBE),
	};
});
vi.mock('./reported-content.ts', async (original) => {
	const actual = await original<typeof import('./reported-content.ts')>();
	return {
		...actual,
		loadContent: async (...input: Parameters<typeof actual.loadContent>) => {
			const content = await actual.loadContent(...input);
			await race.afterContentRead();
			return content;
		},
	};
});

const { fileReport } = await import('./file-report.ts');

const SEED = { type: 'pattern', id: 'comments' };
const TRIBE = 'trb_comments';
const POST = { kind: 'post', postId: 'tpo_1' } as const;
const AUTHOR = 'author-1';
const REGULARS = ['anna-reg', 'bert-reg', 'cleo-reg', 'dora-reg'];

let postgres: PostgresServer<typeof schema>;
let db: DbHandle;

beforeAll(async () => {
	postgres = await startLocalPostgres(schema);
	db = postgres.db as unknown as DbHandle;
	race.db = db;
	await db.insert(user).values([AUTHOR, ...REGULARS].map((id) => makeUser({ id })));
});

afterAll(async () => {
	await postgres?.close();
});

beforeEach(async () => {
	race.isTribeLocked = true;
	race.afterContentRead = async () => {};
	for (const table of [tribeDecision, tribeReport, tribePost, tribeMember, tribe]) await db.delete(table);
	await db.insert(tribe).values({ id: TRIBE, seedType: SEED.type, seedId: SEED.id, postCount: 5 });
	await db
		.insert(tribeMember)
		.values(REGULARS.map((userId) => ({ tribeId: TRIBE, userId, joinedAt: new Date('2026-01-01T00:00:00Z') })));
	await db
		.insert(tribePost)
		.values({ id: POST.postId, tribeId: TRIBE, authorId: AUTHOR, body: 'Buy', clientNonce: 'aaaa-bbbb' });
	await report(REGULARS[0]);
	await report(REGULARS[1]);
});

const report = (reporterId: string) =>
	fileReport({ seed: SEED, target: POST, reason: 'spam' }, { reporterId, seedAuthorId: null });

async function outcome() {
	const [{ postCount }] = await db.select().from(tribe);
	return { postCount, decisions: await db.$count(tribeDecision, eq(tribeDecision.postId, POST.postId)) };
}

async function untilBothWaitForTheTribe() {
	await vi.waitFor(
		async () => {
			const { rows } = await db.execute<{ waiting: number }>(
				sql`SELECT count(*)::int AS waiting FROM pg_stat_activity WHERE cardinality(pg_blocking_pids(pid)) > 0`,
			);
			expect(rows[0].waiting).toBe(2);
		},
		{ timeout: 10_000, interval: 20 },
	);
}

describe('two reports reach the threshold at the same moment over two connections', () => {
	it('hides the post once and counts it out once', async () => {
		const lockHeld = Promise.withResolvers<void>();
		const release = Promise.withResolvers<void>();
		const holder = db.transaction(async (tx) => {
			await tx.select().from(tribe).for('update');
			lockHeld.resolve();
			await release.promise;
		});
		await lockHeld.promise;
		const reports = Promise.all([report(REGULARS[2]), report(REGULARS[3])]);
		await untilBothWaitForTheTribe().finally(release.resolve);
		await holder;

		expect((await reports).filter(({ hiddenAuthorId }) => hiddenAuthorId === AUTHOR)).toHaveLength(1);
		expect(await outcome()).toEqual({ postCount: 4, decisions: 1 });
	});

	it('hides it twice and miscounts once the tribe is no longer locked', async () => {
		race.isTribeLocked = false;
		const bothRead = Promise.withResolvers<void>();
		let reads = 0;
		race.afterContentRead = async () => {
			reads += 1;
			if (reads === 2) bothRead.resolve();
			await bothRead.promise;
		};
		await Promise.all([report(REGULARS[2]), report(REGULARS[3])]);

		expect(await outcome()).toEqual({ postCount: 3, decisions: 2 });
	});
});
