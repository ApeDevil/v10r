import { sql } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import type { DbHandle } from '#lib/server/db/index.ts';
import { rowsOf } from '#lib/server/db/rows.ts';
import { bindRequest } from '#lib/state/bound-request.ts';
import { startLocalPostgres } from './local-postgres.fixture';
import { type NoteDraft, noteStore, REPLAY_TABLES } from './replay-after-deletion.fixture';

const ACCOUNT = 'account-1';
const WINDOW_MS = 24 * 3_600_000;

const postgres = await startLocalPostgres({});
const db = postgres.db as unknown as DbHandle;
await postgres.db.$client.query(REPLAY_TABLES);
const store = noteStore(db);

type Connection = Awaited<ReturnType<typeof postgres.db.$client.connect>>;

const askFor = (title: string, issuedAt = Date.now()) =>
	bindRequest({ title, issuedAt: new Date(issuedAt).toISOString() } satisfies NoteDraft);
const noteCount = async () => rowsOf(await db.execute(sql`SELECT 1 FROM replay.note`)).length;
const untilOneWaits = () =>
	expect
		.poll(async () => {
			const waiting = await db.execute(
				sql`SELECT 1 FROM pg_stat_activity WHERE cardinality(pg_blocking_pids(pid)) > 0`,
			);
			return rowsOf(waiting).length;
		})
		.toBe(1);

async function holdingTransaction<T>(work: (connection: Connection) => Promise<T>) {
	const connection = await postgres.db.$client.connect();
	try {
		await connection.query('BEGIN');
		return await work(connection);
	} finally {
		await connection.query('ROLLBACK');
		connection.release();
	}
}

beforeEach(async () => {
	await db.execute(sql`TRUNCATE replay.note, replay.create_receipt`);
});

afterAll(() => postgres.close());

describe('duplicates that arrive at the same time', () => {
	it('create one note, and every caller gets its id', async () => {
		const request = askFor('plan');
		const answers = await Promise.all(Array.from({ length: 8 }, () => store.create(ACCOUNT, request)));

		expect(new Set(answers.map(({ noteId }) => noteId)).size).toBe(1);
		expect(answers.filter(({ repeated }) => !repeated)).toHaveLength(1);
		expect(await noteCount()).toBe(1);
	});

	it('create nothing after the note was deleted', async () => {
		const request = askFor('plan');
		const { noteId } = await store.create(ACCOUNT, request);
		await store.remove(ACCOUNT, noteId);
		const answers = await Promise.all(Array.from({ length: 8 }, () => store.create(ACCOUNT, request)));

		for (const answer of answers) expect(answer).toEqual({ noteId, repeated: true, noteExists: false });
		expect(await noteCount()).toBe(0);
	});

	it('create two notes when the server looks for the receipt before it claims the key', async () => {
		const { idempotencyKey } = askFor('plan');
		const lookUp = 'SELECT 1 FROM replay.create_receipt WHERE idempotency_key = $1';
		const insertNote = "INSERT INTO replay.note VALUES (gen_random_uuid(), 'account-1', 'plan')";

		await holdingTransaction(async (first) => {
			expect((await first.query(lookUp, [idempotencyKey])).rowCount).toBe(0);
			expect((await postgres.db.$client.query(lookUp, [idempotencyKey])).rowCount).toBe(0);
			await postgres.db.$client.query(insertNote);
			await first.query(insertNote);
			await first.query('COMMIT');
		});

		expect(await noteCount()).toBe(2);
	});
});

describe('a retry that waits while its receipt is being pruned', () => {
	async function retryPrunedWhileWaiting(retry: (request: ReturnType<typeof askFor>) => Promise<unknown>) {
		const expiresAt = Date.now() + 1_500;
		const request = askFor('plan', expiresAt - WINDOW_MS);
		const { noteId } = await store.create(ACCOUNT, request);
		await store.remove(ACCOUNT, noteId);

		return holdingTransaction(async (pruning) => {
			await pruning.query('DELETE FROM replay.create_receipt');
			const answer = Promise.allSettled([retry(request)]);
			await untilOneWaits();
			expect(Date.now()).toBeLessThan(expiresAt);
			await pruning.query('SELECT pg_sleep_until($1)', [new Date(expiresAt + 50).toISOString()]);
			await pruning.query('COMMIT');
			return (await answer)[0];
		});
	}

	it('is refused, because its age is read after the wait', async () => {
		const answer = await retryPrunedWhileWaiting((request) => store.create(ACCOUNT, request));

		expect(answer).toMatchObject({ status: 'rejected', reason: { reason: 'expired' } });
		expect(await noteCount()).toBe(0);
	});

	it('brings the note back when its age is read at the start of the transaction', async () => {
		const readingEarly = noteStore(db, () => sql`now()`);
		const answer = await retryPrunedWhileWaiting((request) => readingEarly.create(ACCOUNT, request));

		expect(answer).toMatchObject({ status: 'fulfilled', value: { repeated: false } });
		expect(await noteCount()).toBe(1);
	});
});

describe('what the receipts cost', () => {
	it('a few hundred bytes each, index included, until they expire', async () => {
		const receipts = 50_000;
		await db.execute(sql`
			INSERT INTO replay.create_receipt
			SELECT 'account-' || lpad((n % 500)::text, 28, '0'), gen_random_uuid(), sha256(n::text::bytea), gen_random_uuid(),
				clock_timestamp() + n * interval '1 second'
			FROM generate_series(1, ${receipts}) AS n`);
		const [{ bytes }] = rowsOf<{ bytes: string }>(
			await db.execute(sql`SELECT pg_total_relation_size('replay.create_receipt')::text AS bytes`),
		);
		const perReceipt = Number(bytes) / receipts;
		console.info(`receipt: ${Math.round(perReceipt)} bytes`);

		expect(perReceipt).toBeGreaterThan(100);
		expect(perReceipt).toBeLessThan(400);
	});
});
