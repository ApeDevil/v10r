import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
	type AttributeRecord,
	addAttribute,
	changeAttributeKind,
	coreAttributeKinds,
	createAttributeEngine,
	emptyAttributeRecord,
	setAttributeValue,
} from '#lib/dynamic-attributes/index.ts';
import { makeUser } from '#lib/server/test/fixtures.ts';

let closeDatabase = async () => {};

vi.mock('#lib/server/db/index.ts', async () => {
	const { createTestDb } = await import('#lib/server/test/db.ts');
	const { db, client } = await createTestDb();
	closeDatabase = () => client.close();
	return { db };
});
vi.mock('#lib/server/ai/deskbot-retrieval.ts', () => ({ followAiContextChange: vi.fn() }));
vi.mock('#lib/server/http/guards.ts', () => ({ guardApiUser: () => ({ user: { id: 'owner-rec' } }) }));
vi.mock('#lib/server/http/rate-limit.ts', () => ({
	createLimiter: () => ({ limit: async () => ({ success: true }) }),
	rateLimitResponse: vi.fn(),
}));

const { PUT } = await import('./+server.ts');
const { createRecordFile } = await import('#lib/server/db/desk/mutations.ts');
const { getRecordByFileId } = await import('#lib/server/db/desk/queries.ts');
const { db } = await import('#lib/server/db/index.ts');
const { fileRevision, user } = await import('#lib/server/db/schema/index.ts');

const OWNER = makeUser({ id: 'owner-rec' });
const engine = createAttributeEngine(coreAttributeKinds);

async function newRecord() {
	const result = await createRecordFile(OWNER.id, 'Asset');
	if (result.status !== 'created') throw new Error('not created');
	return result.file.id;
}

const put = (id: string, body: object) =>
	PUT({
		params: { id },
		locals: {},
		request: new Request(`https://example.test/api/desk/files/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
	} as Parameters<typeof PUT>[0]);

const holding = (part: object) => ({
	format: 1,
	attributes: [{ id: 'att_0000000001', label: 'Notes', kind: 'text', value: '', config: {}, ...part }],
	removed: [],
});

describe('a record request against the real database', () => {
	beforeAll(async () => {
		await db.insert(user).values([OWNER]);
	});
	afterAll(() => closeDatabase());

	it.each([
		['a wrongly typed value', { document: holding({ value: 42 }) }, 422],
		['an oversized value', { document: holding({ value: 'x'.repeat(2001) }) }, 422],
		['U+0000', { document: holding({ value: 'a\u0000b' }) }, 422],
		['half a character', { document: holding({ value: 'half \ud83e' }) }, 422],
		['half a character in a label', { document: holding({ label: '\udde6' }) }, 422],
		['an unknown kind holding half a character', { document: holding({ kind: 'app.x', value: ['\ud83e'] }) }, 422],
		['a file name with U+0000', { document: holding({}), name: 'a\u0000b' }, 400],
		['an oversized body', { document: holding({}), padding: 'x'.repeat(1_200_000) }, 413],
	])('answers %s with a refusal and stores nothing', async (_name, body, status) => {
		const id = await newRecord();
		const response = await put(id, { ...body, expectedVersion: 0 });

		expect(response.status).toBe(status);
		expect(await response.json()).toMatchObject({ error: { code: expect.any(String), message: expect.any(String) } });
		expect(await getRecordByFileId(id, OWNER.id)).toMatchObject({
			file: { name: 'Asset' },
			record: { document: emptyAttributeRecord(), version: 0 },
		});
		expect(await db.select().from(fileRevision)).toEqual([]);
	});

	it('stores text a conversion had to shorten in the middle of a character', async () => {
		const added = addAttribute(emptyAttributeRecord(), { label: 'Notes', kind: 'multiline' }, engine);
		if (!added.ok) throw new Error(added.refusal);
		const long = setAttributeValue(added.record, added.attributeId, `${'x'.repeat(1999)}🧬 tail`, engine);
		if (!long.ok) throw new Error(long.refusal);
		const converted = changeAttributeKind(long.record, added.attributeId, 'text', engine);
		if (!converted.ok) throw new Error(converted.refusal);

		const id = await newRecord();
		const response = await put(id, { document: converted.record, expectedVersion: 0 });

		expect(response.status).toBe(200);
		const stored = (await getRecordByFileId(id, OWNER.id))?.record.document as AttributeRecord;
		expect(stored).toEqual(converted.record);
	});
});
