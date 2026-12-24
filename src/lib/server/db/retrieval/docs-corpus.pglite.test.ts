import type { PGlite } from '@electric-sql/pglite';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestDb } from '#lib/server/test/db.ts';
import { makeUser } from '#lib/server/test/fixtures.ts';
import { user } from '../schema/auth/_better-auth';
import { chunk, document, embeddingModel } from '../schema/retrieval';
import type { Database } from '../types';
import { type DocsCorpusChunk, listDocsCorpusCopies, publishDocsDocument, retireDocsDocuments } from './docs-corpus';

let db: Database;
let client: PGlite;

const OWNER = makeUser({ id: 'user-docs-corpus' });
const PAGE = '/docs/foundation/prd';

const copy = (id: string, derivationKey: string) => ({
	id,
	userId: OWNER.id,
	title: 'PRD',
	sourceUri: PAGE,
	resourceKey: `doc:${PAGE}`,
	locale: 'en',
	totalTokens: 6,
	contentHash: 'raw',
	derivationKey,
});

const chunksOf = (id: string, embeddingModelId = 'emb'): DocsCorpusChunk[] => [
	{ id: `${id}_s`, level: 'section', position: 0, content: 'section', tokenCount: 3, contentHash: 's' },
	{
		id: `${id}_p`,
		parentId: `${id}_s`,
		level: 'paragraph',
		position: 0,
		content: 'paragraph',
		tokenCount: 3,
		contentHash: 'p',
		embeddingModelId,
		embedding: Array.from({ length: 1536 }, () => 0.1),
	},
];

const chunkIds = async () => (await db.select({ id: chunk.id }).from(chunk)).map((row) => row.id).sort();

describe('the docs corpus store', () => {
	beforeAll(async () => {
		const created = await createTestDb();
		db = created.db as unknown as Database;
		client = created.client;
		await db.insert(user).values(OWNER);
		await db.insert(embeddingModel).values({ id: 'emb', provider: 'test', modelName: 'test', dimensions: 1536 });
	});
	beforeEach(async () => {
		await db.delete(document);
	});
	afterAll(async () => {
		await client?.close();
	});

	it('publishes the replacement and retires what it replaces together', async () => {
		await publishDocsDocument(db, copy('old', 'k1'), chunksOf('old'), []);
		await publishDocsDocument(db, copy('new', 'k2'), chunksOf('new'), ['old']);

		expect(await listDocsCorpusCopies(db)).toEqual([{ id: 'new', sourceUri: PAGE, derivationKey: 'k2' }]);
		expect(await chunkIds()).toEqual(['new_p', 'new_s']);
		const [stored] = await db.select().from(document).where(eq(document.id, 'new'));
		expect(stored).toMatchObject({ status: 'ready', derivationOutcome: 'complete', totalChunks: 2 });
	});

	it('leaves no key behind and keeps the prior copy when a chunk cannot be stored', async () => {
		await publishDocsDocument(db, copy('old', 'k1'), chunksOf('old'), []);

		await expect(
			publishDocsDocument(db, copy('new', 'k2'), chunksOf('new', 'unknown-model'), ['old']),
		).rejects.toThrow();

		expect(await listDocsCorpusCopies(db)).toEqual([{ id: 'old', sourceUri: PAGE, derivationKey: 'k1' }]);
		expect(await chunkIds()).toEqual(['old_p', 'old_s']);
	});

	it('lists every live copy of a page, so a duplicate can be retired', async () => {
		await publishDocsDocument(db, copy('a', 'k1'), chunksOf('a'), []);
		await publishDocsDocument(db, copy('b', 'k1'), chunksOf('b'), []);
		const copies = await listDocsCorpusCopies(db);
		expect(copies.map((c) => c.id).sort()).toEqual(['a', 'b']);

		await retireDocsDocuments(
			db,
			copies.slice(1).map((c) => c.id),
		);
		expect((await listDocsCorpusCopies(db)).map((c) => c.id)).toEqual([copies[0]?.id]);
	});
});
