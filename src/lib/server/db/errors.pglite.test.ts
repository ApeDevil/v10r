import type { PGlite } from '@electric-sql/pglite';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { user } from '#lib/server/db/schema/auth/_better-auth.ts';
import { apiError } from '#lib/server/http/response.ts';
import { makeUser } from '#lib/server/test/fixtures.ts';
import { classifyDbError, safeDbMessage } from './errors';

let testClient: PGlite;

vi.mock('#lib/server/db/index.ts', async () => {
	const { createTestDb } = await import('#lib/server/test/db.ts');
	const { db, client } = await createTestDb();
	testClient = client;
	return { db };
});

const { db } = await import('#lib/server/db/index.ts');

const EXISTING = makeUser({ id: 'original', email: 'sentinel-timeout-7f3a@example.com' });
const DUPLICATE = makeUser({ id: 'repeated', email: EXISTING.email });

async function failureOf(run: () => PromiseLike<unknown>): Promise<unknown> {
	try {
		await run();
	} catch (error) {
		return error;
	}
	throw new Error('expected the statement to be refused');
}

const duplicates = {
	'straight from the driver': () =>
		testClient.query('INSERT INTO auth."user" (id, name, email) VALUES ($1, $2, $3)', [
			DUPLICATE.id,
			DUPLICATE.name,
			DUPLICATE.email,
		]),
	'wrapped by Drizzle': () => db.insert(user).values(DUPLICATE),
	'wrapped by Drizzle inside a transaction': () => db.transaction((tx) => tx.insert(user).values(DUPLICATE)),
};

describe('classifyDbError on real PostgreSQL failures', () => {
	beforeAll(async () => {
		await db.insert(user).values(EXISTING);
	});

	afterAll(async () => {
		await testClient?.close();
	});

	it.each(Object.entries(duplicates))('answers 409 for a duplicate key %s, without its details', async (_, insert) => {
		const failure = classifyDbError(await failureOf(insert));
		expect(failure).toMatchObject({ kind: 'constraint', code: '23505' });

		const response = apiError(failure.toStatus(), failure.kind, safeDbMessage(failure.kind));
		expect(response.status).toBe(409);
		const exposed = `${await response.text()}${JSON.stringify(failure.toJSON())}${failure.message}`;
		for (const detail of [EXISTING.email, 'user_email', 'duplicate key', 'insert into']) {
			expect(exposed.toLowerCase()).not.toContain(detail);
		}
		expect(failure.cause).toBeUndefined();
	});

	it('leaves a wrapped failure that is no duplicate as it was', async () => {
		const notADuplicate = await failureOf(() => db.execute(sql`SELECT missing_column FROM auth."user"`));
		expect(classifyDbError(notADuplicate)).toMatchObject({ kind: 'unknown', code: undefined });
	});
});
