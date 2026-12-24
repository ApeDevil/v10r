import type { PGlite } from '@electric-sql/pglite';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

let testClient: PGlite;

vi.mock('#lib/server/db/index.ts', async () => {
	const { createTestDb } = await import('#lib/server/test/db.ts');
	const { db, client } = await createTestDb();
	testClient = client;
	return { db };
});

const { db } = await import('#lib/server/db/index.ts');
const { temporalRecord } = await import('#lib/server/db/schema/index.ts');
const { addTemporalRecord } = await import('./mutations');
const { queryTemporalAt } = await import('./queries');

const validAt = async (instant: string) => (await queryTemporalAt(instant)).map((row) => row.description);

beforeEach(async () => {
	await db.delete(temporalRecord);
});
afterAll(async () => {
	await testClient?.close();
});

describe('valid time', () => {
	it('gives the instant two adjacent periods share to the later one only', async () => {
		await addTemporalRecord({ description: 'old', validFrom: '2026-01-01T00:00Z', validTo: '2026-02-01T00:00Z' });
		await addTemporalRecord({ description: 'new', validFrom: '2026-02-01T00:00Z' });
		expect(await validAt('2025-12-31T23:59:59.999Z')).toEqual([]);
		expect(await validAt('2026-01-01T00:00Z')).toEqual(['old']);
		expect(await validAt('2026-01-31T23:59:59.999Z')).toEqual(['old']);
		expect(await validAt('2026-02-01T00:00Z')).toEqual(['new']);
		expect(await validAt('2126-02-01T00:00Z')).toEqual(['new']);
	});

	it('compares instants, not wall clocks', async () => {
		await addTemporalRecord({ description: 'tariff', validFrom: '2026-07-01T00:00+02:00' });
		expect(await validAt('2026-06-30T22:00Z')).toEqual(['tariff']);
		expect(await validAt('2026-06-30T23:59+02:00')).toEqual([]);
		expect(await validAt('2026-07-01')).toEqual(['tariff']);
	});

	it('refuses a period that ends before or when it starts, and a date it cannot read', async () => {
		for (const validTo of ['2026-01-01T00:00Z', '2025-01-01T00:00Z'])
			await expect(addTemporalRecord({ description: 'x', validFrom: '2026-01-01T00:00Z', validTo })).rejects.toThrow();
		await expect(queryTemporalAt('not a date')).rejects.toThrow();
		expect(await db.select().from(temporalRecord)).toEqual([]);
	});
});

describe('the exclusion constraint of docs/blueprint/db/relational.md', () => {
	it('refuses overlapping periods of one entity, and accepts adjacent ones and another entity', async () => {
		const { PGlite } = await import('@electric-sql/pglite');
		const client = await PGlite.create({ extensions: { btree_gist } });
		await client.exec(`
			CREATE EXTENSION btree_gist;
			CREATE TABLE price (
				product_id text NOT NULL,
				valid_during tstzrange NOT NULL CHECK (NOT isempty(valid_during)),
				EXCLUDE USING gist (product_id WITH =, valid_during WITH &&)
			);
		`);
		const add = (product: string, period: string) =>
			client.query('INSERT INTO price VALUES ($1, $2)', [product, period]);
		await add('a', '[2026-01-01, 2026-02-01)');
		await add('a', '[2026-02-01,)');
		await add('b', '[2026-01-15, 2026-03-01)');
		await expect(add('a', '[2026-01-31, 2026-02-02)')).rejects.toMatchObject({ code: '23P01' });
		await expect(add('c', 'empty')).rejects.toMatchObject({ code: '23514' });
		await client.close();
	});
});
