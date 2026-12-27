import { pushSchema } from 'drizzle-kit/api';
import { eq, isNull, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { pgSchema, text } from 'drizzle-orm/pg-core';
import pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DbHandle } from '#lib/server/db/index.ts';
import { rowsOf } from '#lib/server/db/rows.ts';
import { adminAuditLog, adminSchema } from '#lib/server/db/schema/admin/audit-log.ts';
import { authSchema, session, user } from '#lib/server/db/schema/auth/_better-auth.ts';
import { actorAttributionEnum } from '#lib/server/db/schema/auth/actor-attribution.ts';
import { grant, grantKindEnum } from '#lib/server/db/schema/auth/grant.ts';
import { makeUser } from '#lib/server/test/fixtures.ts';
import { startLocalPostgres } from '#lib/server/test/local-postgres.fixture.ts';

/**
 * Both commit orders of a write and the revocation of the right it needs, on separate connections.
 * PGlite has one connection, so there the two could never overlap.
 *
 * No test sleeps: a transaction is held open by the test, and the next step starts once
 * PostgreSQL itself reports the other one as waiting for a lock.
 */
const proofSchema = pgSchema('proof');
const entry = proofSchema.table('entry', { id: text('id').primaryKey(), authorId: text('author_id').notNull() });

const server = await startLocalPostgres();
const pool = new pg.Pool({ connectionString: server.url, max: 8, lock_timeout: 10_000 });
const db = drizzle(pool) as unknown as DbHandle;
vi.doMock('#lib/server/db/index.ts', () => ({ db }));

const { listActiveGrantKinds, revokeCapability } = await import('#lib/server/auth/grants.ts');
const { guardApiBlogAuthor } = await import('./guards');
const { writeWhileGranted } = await import('./granted-write');

type Transaction = Parameters<Parameters<DbHandle['transaction']>[0]>[0];

const WRITER = makeUser({ id: 'writer-1' });
const ADMIN = makeUser({ id: 'operator-1' });
const right = { userId: WRITER.id, kind: 'blog-author' as const };
const revoke = () => revokeCapability({ ...right, actor: { id: ADMIN.id, email: ADMIN.email } });

const addEntry = (tx: Pick<DbHandle, 'insert'>, id = 'entry-1') => tx.insert(entry).values({ id, authorId: WRITER.id });
const entries = async () => (await db.select({ id: entry.id }).from(entry)).map((row) => row.id);
const rightIsActive = async () =>
	(await db.select({ id: grant.id }).from(grant).where(isNull(grant.revokedAt))).length === 1;

/** The process ids of the connections that wait for a lock another transaction holds. */
const waitingConnections = async () =>
	rowsOf<{ pid: number }>(
		await db.execute(sql`SELECT pid FROM pg_stat_activity
			WHERE datname = current_database() AND cardinality(pg_blocking_pids(pid)) > 0 ORDER BY query_start`),
	).map((row) => row.pid);
const untilWaiting = (count: number) =>
	vi.waitFor(async () => expect(await waitingConnections()).toHaveLength(count), { timeout: 5_000, interval: 10 });

const openTransactions = new Set<() => void>();

/** Opens a transaction, runs `step` in it and keeps it open until `commit` is called. */
async function heldOpen<T>(
	run: (step: (tx: Transaction) => Promise<void>) => Promise<T>,
	body: (tx: Transaction) => Promise<unknown>,
) {
	const reached = Promise.withResolvers<void>();
	const release = Promise.withResolvers<void>();
	openTransactions.add(release.resolve);
	const finished = run(async (tx) => {
		await body(tx);
		reached.resolve();
		await release.promise;
	});
	await Promise.race([reached.promise, finished]);
	return {
		commit: () => {
			release.resolve();
			return finished;
		},
	};
}

/** The real revocation, stopped between marking the right as revoked and committing. */
async function revocationBeforeCommit() {
	const sessionInUse = await heldOpen(
		(step) => db.transaction(step),
		(tx) => tx.select().from(session).where(eq(session.userId, WRITER.id)).for('update'),
	);
	const revoked = revoke();
	await untilWaiting(1);
	const [pid] = await waitingConnections();
	return {
		commit: async () => {
			await sessionInUse.commit();
			await revoked;
		},
		cancel: async () => {
			await db.execute(sql`SELECT pg_cancel_backend(${pid})`);
			await expect(revoked).rejects.toThrow();
			await sessionInUse.commit();
		},
	};
}

beforeAll(async () => {
	const tables = {
		proofSchema,
		entry,
		authSchema,
		user,
		session,
		grant,
		grantKindEnum,
		actorAttributionEnum,
		adminSchema,
		adminAuditLog,
	};
	const { apply } = await pushSchema(tables, db as never, ['proof', 'auth', 'admin']);
	await apply();
});

afterAll(async () => {
	await pool.end();
	await server.close();
});

afterEach(() => {
	for (const release of openTransactions) release();
	openTransactions.clear();
});

beforeEach(async () => {
	await db.execute(sql`TRUNCATE ${entry}, ${user}, ${adminAuditLog} CASCADE`);
	await db.insert(user).values([WRITER, ADMIN]);
	await db.insert(grant).values({ id: 'grt_writer', ...right, grantedBy: ADMIN.id });
	await db.insert(session).values({
		id: 'ses_writer',
		userId: WRITER.id,
		token: 'writer-token',
		expiresAt: new Date(Date.now() + 3_600_000),
	});
});

describe('a right checked before the write', () => {
	it('is stale once the revocation commits in between: the guard passes and the write lands', async () => {
		const locals = {
			user: WRITER,
			session: { id: 'ses_writer' },
			grants: await listActiveGrantKinds(WRITER.id),
		} as unknown as App.Locals;
		expect('error' in guardApiBlogAuthor(locals)).toBe(false);

		await revoke();
		expect('error' in guardApiBlogAuthor(locals)).toBe(false);
		await addEntry(db);

		expect(await rightIsActive()).toBe(false);
		expect(await entries()).toEqual(['entry-1']);
	});

	it.each([
		['without a lock', (tx: Transaction) => tx.select().from(grant).where(isNull(grant.revokedAt))],
		[
			'with FOR KEY SHARE, which a revocation does not wait for',
			(tx: Transaction) => tx.select().from(grant).where(isNull(grant.revokedAt)).for('key share'),
		],
	])('in the same transaction %s still lets the write commit after the revocation', async (_lock, check) => {
		await db.transaction(async (tx) => {
			expect(await check(tx)).toHaveLength(1);
			await revoke();
			expect(await rightIsActive()).toBe(false);
			await addEntry(tx);
		});

		expect(await entries()).toEqual(['entry-1']);
	});
});

describe('writeWhileGranted', () => {
	it('refuses the write when the revocation commits first', async () => {
		const revocation = await revocationBeforeCommit();
		const write = vi.fn(addEntry);
		const answer = writeWhileGranted(db, right, write);
		await untilWaiting(2);
		await revocation.commit();

		expect(await answer).toEqual({ granted: false });
		expect(write).not.toHaveBeenCalled();
		expect(await entries()).toEqual([]);
	});

	it('writes when the revocation it waited for is rolled back', async () => {
		const revocation = await revocationBeforeCommit();
		const answer = writeWhileGranted(db, right, addEntry);
		await untilWaiting(2);
		await revocation.cancel();

		expect(await answer).toMatchObject({ granted: true });
		expect(await entries()).toEqual(['entry-1']);
		expect(await rightIsActive()).toBe(true);
	});

	it('makes the revocation wait when the write comes first, and refuses the next write', async () => {
		const writer = await heldOpen((step) => writeWhileGranted(db, right, step), addEntry);
		const revoked = revoke();
		await untilWaiting(1);
		expect(await rightIsActive()).toBe(true);
		await writer.commit();
		await revoked;

		expect(await entries()).toEqual(['entry-1']);
		expect(await rightIsActive()).toBe(false);
		expect(await writeWhileGranted(db, right, (tx) => addEntry(tx, 'entry-2'))).toEqual({ granted: false });
		expect(await entries()).toEqual(['entry-1']);
	});

	it('lets two holders write side by side', async () => {
		const first = await heldOpen((step) => writeWhileGranted(db, right, step), addEntry);
		expect(await writeWhileGranted(db, right, (tx) => addEntry(tx, 'entry-2'))).toMatchObject({ granted: true });
		await first.commit();

		expect((await entries()).sort()).toEqual(['entry-1', 'entry-2']);
	});

	it('fails with 40001 and writes nothing inside a repeatable read transaction that began before the revocation', async () => {
		const outer = db.transaction(
			async (tx) => {
				await tx.select().from(user);
				await revoke();
				return writeWhileGranted(tx, right, addEntry);
			},
			{ isolationLevel: 'repeatable read' },
		);

		await expect(outer).rejects.toMatchObject({ cause: { code: '40001' } });
		expect(await entries()).toEqual([]);
	});
});
