import { PGlite } from '@electric-sql/pglite';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/pglite';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import type { DbHandle } from '#lib/server/db/index.ts';
import { type BoundRequest, bindRequest } from '#lib/state/bound-request.ts';
import { type NoteDraft, noteStore, REPLAY_TABLES } from './replay-after-deletion.fixture';

const MINUTE = 60;
const HOUR = 60 * MINUTE;
const ACCOUNT = 'account-1';

const client = new PGlite();
await client.exec(REPLAY_TABLES);
const db = drizzle(client) as unknown as DbHandle;

let secondsLater = 0;
const store = noteStore(db, () => sql`(clock_timestamp() + ${secondsLater} * interval '1 second')`);

const askFor = (title: string, clientClockOffset = 0) =>
	bindRequest({
		title,
		issuedAt: new Date(Date.now() + (secondsLater + clientClockOffset) * 1000).toISOString(),
	} satisfies NoteDraft);
const titles = async () =>
	(await client.query<{ title: string }>('SELECT title FROM replay.note ORDER BY title')).rows.map(
		({ title }) => title,
	);
const receiptCount = async () => (await client.query('SELECT 1 FROM replay.create_receipt')).rows.length;

async function createdThenDeleted(title = 'plan', clientClockOffset = 0) {
	const request = askFor(title, clientClockOffset);
	const { noteId } = await store.create(ACCOUNT, request);
	await store.remove(ACCOUNT, noteId);
	return { request, noteId };
}

beforeEach(async () => {
	secondsLater = 0;
	await client.exec('TRUNCATE replay.note, replay.create_receipt');
});

afterAll(() => client.close());

describe('a create repeated inside the protection window', () => {
	it('repeats the first answer while the note exists', async () => {
		const request = askFor('plan');
		const first = await store.create(ACCOUNT, request);

		expect(first).toEqual({ noteId: first.noteId, repeated: false, noteExists: true });
		expect(await store.create(ACCOUNT, request)).toEqual({ noteId: first.noteId, repeated: true, noteExists: true });
		expect(await titles()).toEqual(['plan']);
	});

	it.each([
		['at once', 0],
		['a minute before the window ends', 24 * HOUR - MINUTE],
	])('says that the note is gone instead of bringing it back, %s', async (_when, elapsed) => {
		const { request, noteId } = await createdThenDeleted();
		secondsLater = elapsed;
		await store.pruneReceipts();

		expect(await store.create(ACCOUNT, request)).toEqual({ noteId, repeated: true, noteExists: false });
		expect(await titles()).toEqual([]);
	});

	it('refuses the key with another body and keeps the note deleted', async () => {
		const { request } = await createdThenDeleted();
		const altered = { ...request, body: askFor('other').body };

		await expect(store.create(ACCOUNT, altered)).rejects.toThrow('other-body');
		expect(await titles()).toEqual([]);
	});

	it('keeps the keys of two accounts apart', async () => {
		const { request } = await createdThenDeleted();

		expect(await store.create('account-2', request)).toMatchObject({ repeated: false });
	});

	it('leaves no receipt when the note cannot be stored, so the retry works', async () => {
		const request = askFor('plan');
		await client.exec('ALTER TABLE replay.note ADD CONSTRAINT refuse_all CHECK (false)');
		await expect(store.create(ACCOUNT, request)).rejects.toThrow();
		await client.exec('ALTER TABLE replay.note DROP CONSTRAINT refuse_all');

		expect(await receiptCount()).toBe(0);
		expect(await store.create(ACCOUNT, request)).toMatchObject({ repeated: false });
	});
});

describe('a create repeated beyond the protection window', () => {
	it.each([
		['before the receipt is pruned', false],
		['after the receipt is pruned', true],
	])('is refused %s, and nothing is stored', async (_when, pruned) => {
		const { request } = await createdThenDeleted();
		secondsLater = 24 * HOUR + 1;
		if (pruned) expect(await store.pruneReceipts()).toBe(1);

		await expect(store.create(ACCOUNT, request)).rejects.toThrow('expired');
		expect(await titles()).toEqual([]);
		expect(await receiptCount()).toBe(pruned ? 0 : 1);
	});

	it('never finds a pruned receipt together with an accepted age, whatever the client clock said', async () => {
		for (const clientClockOffset of [-23 * HOUR, -MINUTE, 0, 4 * MINUTE]) {
			secondsLater = 0;
			const { request } = await createdThenDeleted('plan', clientClockOffset);
			for (let elapsed = 0; elapsed <= 25 * HOUR; elapsed += 30 * MINUTE) {
				secondsLater = elapsed;
				await store.pruneReceipts();
				await store.create(ACCOUNT, request).catch((refusal) => expect(refusal).toMatchObject({ reason: 'expired' }));
				expect(await titles()).toEqual([]);
			}
			expect(await receiptCount()).toBe(0);
		}
	});
});

describe('a client clock that is wrong', () => {
	it.each([
		['more than the window behind', -25 * HOUR, 'expired'],
		['further ahead than tolerated', 6 * MINUTE, 'issued-in-the-future'],
	])('%s: the first attempt is refused and leaves nothing', async (_how, offset, reason) => {
		await expect(store.create(ACCOUNT, askFor('plan', offset))).rejects.toThrow(reason);
		expect(await titles()).toEqual([]);
		expect(await receiptCount()).toBe(0);
	});
});

describe('a delete sent by another account', () => {
	it('leaves the note where it is', async () => {
		const { noteId } = await store.create(ACCOUNT, askFor('plan'));
		await store.remove('account-2', noteId);

		expect(await titles()).toEqual(['plan']);
	});
});

describe('creating the same note again on purpose', () => {
	it.each([
		['inside the window', HOUR],
		['beyond the window', 25 * HOUR],
	])('works with a new request, %s', async (_when, elapsed) => {
		const { noteId } = await createdThenDeleted();
		secondsLater = elapsed;
		const again = await store.create(ACCOUNT, askFor('plan'));

		expect(again).toMatchObject({ repeated: false, noteExists: true });
		expect(again.noteId).not.toBe(noteId);
		expect(await titles()).toEqual(['plan']);
	});

	it('is not touched by late retries of the first create and the first delete', async () => {
		const { request, noteId } = await createdThenDeleted();
		await store.create(ACCOUNT, askFor('plan'));

		expect(await store.create(ACCOUNT, request)).toEqual({ noteId, repeated: true, noteExists: false });
		await store.remove(ACCOUNT, noteId);
		expect(await titles()).toEqual(['plan']);
	});
});

describe('what brings the deleted note back', () => {
	it('a receipt that is deleted together with its note', async () => {
		await client.exec(`ALTER TABLE replay.create_receipt ADD CONSTRAINT receipt_of_note
			FOREIGN KEY (note_id) REFERENCES replay.note ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED`);
		try {
			const { request } = await createdThenDeleted();
			expect(await store.create(ACCOUNT, request)).toMatchObject({ repeated: false });
			expect(await titles()).toEqual(['plan']);
		} finally {
			await client.exec('ALTER TABLE replay.create_receipt DROP CONSTRAINT receipt_of_note');
		}
	});

	it('a pruned receipt when the server does not ask for the age of the request', async () => {
		const createWithoutAge = async ({ idempotencyKey, body }: BoundRequest) => {
			const claimed = await client.query(
				`INSERT INTO replay.create_receipt VALUES ($1, $2, '', gen_random_uuid(), clock_timestamp() + interval '24 hours')
				ON CONFLICT DO NOTHING RETURNING note_id AS id`,
				[ACCOUNT, idempotencyKey],
			);
			for (const { id } of claimed.rows as { id: string }[]) {
				await client.query('INSERT INTO replay.note VALUES ($1, $2, $3)', [id, ACCOUNT, JSON.parse(body).title]);
			}
		};
		const request = askFor('plan');
		await createWithoutAge(request);
		await client.exec('DELETE FROM replay.note');
		await createWithoutAge(request);
		expect(await titles()).toEqual([]);

		secondsLater = 24 * HOUR + 1;
		expect(await store.pruneReceipts()).toBe(1);
		await createWithoutAge(request);
		expect(await titles()).toEqual(['plan']);
	});
});
