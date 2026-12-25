/**
 * The corpus boundary inside a tenant, against the real tier SQL: the deskbot's lane
 * (`source: 'desk'`) never returns a chunk of the same user's web upload, the chatbot's
 * unscoped call still sees every source, and a soft-deleted document is out of both.
 */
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

vi.mock('#lib/server/graph/index.ts', () => ({
	expandViaGraph: vi.fn(async () => []),
	getEntitiesForChunks: vi.fn(async () => []),
}));
vi.mock('../graph-views', () => ({ liveGraphDocuments: vi.fn(async () => ({})) }));

const { searchContextual } = await import('./contextual');
const { searchParentChild } = await import('./parent-child');
const { searchGraph } = await import('./graph');
const { db } = await import('#lib/server/db/index.ts');
const { OVERFETCH_MULTIPLIER, SYSTEM_DOCS_USER_ID } = await import('../config');
const { resourceKey } = await import('#lib/search/resource-key.ts');

const OWNER = makeUser({ id: 'user-scope' });
const OTHER = makeUser({ id: 'user-other' });

/** A unit vector along one axis; documents get distinct but nearby directions. */
function vectorAlong(axis: number, lean = 0): number[] {
	const v = new Array(1536).fill(0);
	v[axis] = 1;
	if (lean) v[(axis + 1) % 1536] = lean;
	return v;
}
const QUERY = vectorAlong(0);

async function seed(
	id: string,
	userId: string,
	source: 'desk' | 'upload' | 'docs',
	deletedAt: Date | null = null,
	sourceUri?: string,
	key?: string,
) {
	await db.insert(document).values({
		id: `doc_${id}`,
		userId,
		title: `Doc ${id}`,
		source,
		sourceUri: sourceUri ?? (source === 'desk' ? `desk_file_${id}` : null),
		resourceKey: key ?? (source === 'docs' && sourceUri ? resourceKey('doc', sourceUri) : null),
		contentHash: `h_${id}`,
		status: 'ready',
		deletedAt,
	});
	// A section parent and a paragraph child, both embedded near the query.
	await db.insert(chunk).values({
		id: `chk_${id}_parent`,
		documentId: `doc_${id}`,
		userId,
		level: 'section',
		position: 0,
		content: `parent ${id} budget total`,
		tokenCount: 3,
		contentHash: `pc_${id}`,
		embeddingModelId: 'emb',
		embedding: vectorAlong(0, 0.2),
	});
	await db.insert(chunk).values({
		id: `chk_${id}`,
		documentId: `doc_${id}`,
		userId,
		parentId: `chk_${id}_parent`,
		level: 'paragraph',
		position: 1,
		content: `child ${id} budget total`,
		tokenCount: 3,
		contentHash: `cc_${id}`,
		embeddingModelId: 'emb',
		embedding: vectorAlong(0, 0.1),
	});
}

describe('sourceScope in the tier SQL', () => {
	beforeAll(async () => {
		await db.insert(user).values([OWNER, OTHER]);
		await db
			.insert(embeddingModel)
			.values({ id: 'emb', provider: 'google', modelName: 'text-embedding-004', dimensions: 1536 });
		await seed('desk1', OWNER.id, 'desk');
		await seed('desk2', OWNER.id, 'desk');
		await seed('upload', OWNER.id, 'upload');
		await seed('gone', OWNER.id, 'desk', new Date());
		await seed('foreign', OTHER.id, 'desk');
		await db.insert(user).values(makeUser({ id: SYSTEM_DOCS_USER_ID }));
		await seed('guide', SYSTEM_DOCS_USER_ID, 'docs', null, '/docs/blueprint/state');
		await seed('pattern', SYSTEM_DOCS_USER_ID, 'docs', null, '/docs/pattern-library/sveltekit-hooks');
		// Each representation on its own: a row whose page path alone names a pattern page
		// (the legacy representation), and one whose resource key alone does.
		await seed(
			'legacy',
			SYSTEM_DOCS_USER_ID,
			'docs',
			null,
			'/docs/pattern-library/query-budget',
			'doc:/docs/blueprint/unrelated',
		);
		await seed('keyed', SYSTEM_DOCS_USER_ID, 'docs', null, '/docs/blueprint/moved', 'doc:/docs/pattern-library/retry');
	});
	afterAll(async () => {
		await testClient?.close();
	});

	it("tier 1 scoped to 'desk' returns only the owner's live desk documents", async () => {
		const hits = await searchContextual('budget total', QUERY, 10, OWNER.id, 'desk');
		const docs = new Set(hits.map((h) => h.documentId));
		expect(docs).toEqual(new Set(['doc_desk1', 'doc_desk2']));
	});

	it('tier 1 unscoped keeps every source the owner has — the chatbot lane is unchanged', async () => {
		const hits = await searchContextual('budget total', QUERY, 10, OWNER.id);
		const docs = new Set(hits.map((h) => h.documentId));
		expect(docs).toEqual(new Set(['doc_desk1', 'doc_desk2', 'doc_upload', 'doc_gone']));
	});

	it('a docs hit carries its resource key beside its page path', async () => {
		const hits = await searchContextual('budget total', QUERY, 10, SYSTEM_DOCS_USER_ID);
		expect(hits.find((h) => h.chunkId === 'chk_guide')).toMatchObject({
			sourceUri: '/docs/blueprint/state',
			resourceKey: 'doc:/docs/blueprint/state',
		});
	});

	it('tier 1 carries each hit’s place in its document — parent, level, position, hash, source uri', async () => {
		const hits = await searchContextual('budget total', QUERY, 10, OWNER.id, 'desk');
		const child = hits.find((h) => h.chunkId === 'chk_desk1');
		expect(child).toMatchObject({
			parentId: 'chk_desk1_parent',
			level: 'paragraph',
			position: 1,
			contentHash: 'cc_desk1',
			sourceUri: 'desk_file_desk1',
		});
		const parent = hits.find((h) => h.chunkId === 'chk_desk1_parent');
		expect(parent).toMatchObject({ parentId: null, level: 'section', position: 0, contentHash: 'pc_desk1' });
	});

	it("tier 2 scoped to 'desk' returns only desk parents", async () => {
		const hits = await searchParentChild(QUERY, 10, OWNER.id, 'desk');
		const docs = new Set(hits.map((h) => h.documentId));
		expect(docs).toEqual(new Set(['doc_desk1', 'doc_desk2']));
	});

	it('the system docs corpus never returns a generated pattern page an older ingest left behind, by path or by resource key (R-3)', async () => {
		for (const hits of [
			await searchContextual('budget total', QUERY, 10, SYSTEM_DOCS_USER_ID),
			await searchParentChild(QUERY, 10, SYSTEM_DOCS_USER_ID),
		]) {
			expect(new Set(hits.map((h) => h.documentId))).toEqual(new Set(['doc_guide']));
		}
	});

	it('a user document at a pattern-looking path is not affected', async () => {
		await seed('lookalike', OWNER.id, 'upload', null, '/docs/pattern-library/mine');
		const hits = await searchContextual('budget total', QUERY, 20, OWNER.id);
		expect(hits.map((h) => h.documentId)).toContain('doc_lookalike');
	});

	it('closer text of another owner takes no place in any tier', async () => {
		const reader = makeUser({ id: 'reader-of-few' });
		const crowd = makeUser({ id: 'crowd-of-many' });
		await db.insert(user).values([reader, crowd]);
		await seed('few', reader.id, 'desk');
		await seed('crowd', crowd.id, 'desk');
		await db.insert(chunk).values(
			Array.from({ length: 2 * OVERFETCH_MULTIPLIER }, (_, position) => ({
				id: `chk_crowd_${position}`,
				documentId: 'doc_crowd',
				userId: crowd.id,
				parentId: 'chk_crowd_parent',
				level: 'paragraph' as const,
				position,
				content: 'zebra',
				tokenCount: 1,
				contentHash: `crowd_${position}`,
				embeddingModelId: 'emb',
				embedding: QUERY,
			})),
		);

		for (const hits of [
			await searchContextual('unmatched', QUERY, 1, reader.id),
			await searchParentChild(QUERY, 1, reader.id),
			await searchGraph(QUERY, 1, 1, reader.id),
		]) {
			expect(hits.map((hit) => hit.documentId)).toEqual(['doc_few']);
		}
	});
});
