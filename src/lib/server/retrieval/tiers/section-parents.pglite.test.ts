import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { makeUser } from '#lib/server/test/fixtures.ts';
import { user } from '../../db/schema/auth/_better-auth';
import { chunk } from '../../db/schema/retrieval/chunk';
import { document } from '../../db/schema/retrieval/document';
import { embeddingModel } from '../../db/schema/retrieval/embedding-model';

let testClient: PGlite;

vi.mock('#lib/server/db/index.ts', async () => {
	const { createTestDb } = await import('#lib/server/test/db.ts');
	const { db, client } = await createTestDb();
	testClient = client;
	return { db };
});

const { searchContextual } = await import('./contextual');
const { searchParentChild } = await import('./parent-child');
const { db } = await import('#lib/server/db/index.ts');

const OWNER = makeUser({ id: 'user-section-parents' });
const QUERY = Array.from({ length: 1536 }, (_, i) => (i === 0 ? 1 : 0));

const stored = (id: string, level: 'section' | 'paragraph') => ({
	id,
	documentId: 'doc_plan',
	userId: OWNER.id,
	level,
	position: 0,
	content: `${id} budget total`,
	tokenCount: 3,
	contentHash: id,
});

describe('an unembedded section parent', () => {
	beforeAll(async () => {
		await db.insert(user).values(OWNER);
		await db.insert(embeddingModel).values({ id: 'emb', provider: 'test', modelName: 'test', dimensions: 1536 });
		await db.insert(document).values({
			id: 'doc_plan',
			userId: OWNER.id,
			title: 'Plan',
			source: 'desk',
			contentHash: 'plan',
			status: 'ready',
		});
		await db.insert(chunk).values(stored('section', 'section'));
		await db
			.insert(chunk)
			.values({ ...stored('paragraph', 'paragraph'), parentId: 'section', embeddingModelId: 'emb', embedding: QUERY });
	});
	afterAll(async () => {
		await testClient?.close();
	});

	it('never surfaces in tier 1, not even through its full text', async () => {
		const hits = await searchContextual('budget total', QUERY, 10, OWNER.id);
		expect(hits.map((h) => h.chunkId)).toEqual(['paragraph']);
	});

	it('is what tier 2 answers with, reached through its child', async () => {
		const hits = await searchParentChild(QUERY, 10, OWNER.id);
		expect(hits.map((h) => h.content)).toEqual([expect.stringContaining('section budget total')]);
	});
});
