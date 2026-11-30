/**
 * Ingestion versus retirement, on real Postgres rows (PGlite): an ingest overtaken by its own
 * withdrawal (a Desk file unpinned or deleted mid-flight) or by a retirement of its document
 * never publishes, never leaves chunks behind, and a graph write that lands after the
 * document was retired reopens and settles the cleanup. The embedding provider, the context
 * model and Neo4j are fakes; the transaction and its condition are real.
 */
import type { PGlite } from '@electric-sql/pglite';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { user } from '#lib/server/db/schema/auth/_better-auth.ts';
import { chunk, document, embeddingModel } from '#lib/server/db/schema/retrieval/index.ts';

let testClient: PGlite;

vi.mock('#lib/server/db/index.ts', async () => {
	const { createTestDb } = await import('#lib/server/test/db.ts');
	const { db, client } = await createTestDb();
	testClient = client;
	return { db };
});
vi.mock('#lib/server/ai/index.ts', () => ({
	loadProviderRegistry: async () => null,
	getActiveProvider: () => null,
}));
vi.mock('#lib/server/retrieval/embed.ts', async () => {
	const { EMBEDDING_DIMENSIONS } = await import('#lib/server/retrieval/config.ts');
	return {
		generateEmbeddings: async (texts: string[]) => texts.map(() => Array(EMBEDDING_DIMENSIONS).fill(0.01)),
	};
});
vi.mock('#lib/server/retrieval/ingest/entity-extract.ts', () => ({
	extractEntitiesFromSections: async () => ({ entities: [], relationships: [] }),
}));

/** Graph fake: configured, and able to run a hook in the middle of the mirror write. */
const graphHooks = { duringMirror: null as null | (() => Promise<void>) };
const deleteDocumentGraph = vi.fn(async () => {});
const storeEntitiesAndRelationships = vi.fn(async () => ({ entityCount: 0, relationshipCount: 0 }));
vi.mock('#lib/server/graph/index.ts', async () => ({
	graphConfigured: () => true,
	...(await import('#lib/server/graph/retrieval/mutations.ts')),
}));
vi.mock('#lib/server/graph/retrieval/mutations.ts', () => ({
	batchCreateChunks: async () => {
		await graphHooks.duringMirror?.();
	},
	batchCreateHasChild: async () => {},
	batchCreateNextChunk: async () => {},
	storeDocumentGraph: storeEntitiesAndRelationships,
	deleteDocumentGraph,
	documentGraphRemains: async () => ({ chunks: 0, entities: 0, relationships: 0 }),
}));

const { db } = await import('#lib/server/db/index.ts');
const { ingest } = await import('./index');
const { retireDocuments } = await import('../retirement');
const { RetrievalError } = await import('../errors');

const OWNER = 'usr_ingest_race';
const CONTENT = '# Notes\n\nA private paragraph about the quarterly plan.\n\nAnother paragraph.';

async function docsOf(sourceUri: string) {
	return db
		.select({
			id: document.id,
			status: document.status,
			deletedAt: document.deletedAt,
			graphMirror: document.graphMirror,
		})
		.from(document)
		.where(eq(document.sourceUri, sourceUri));
}
const chunkCount = async () => (await db.select({ id: chunk.id }).from(chunk)).length;

beforeAll(async () => {
	const { EMBEDDING_DIMENSIONS, EMBEDDING_MODEL_ID } = await import('#lib/server/retrieval/config.ts');
	await db
		.insert(embeddingModel)
		.values({ id: EMBEDDING_MODEL_ID, provider: 'test', modelName: 'test', dimensions: EMBEDDING_DIMENSIONS });
});

beforeEach(async () => {
	await db.delete(user);
	await db.insert(user).values({ id: OWNER, name: 'Racer', email: 'race@example.com' });
	graphHooks.duringMirror = null;
	deleteDocumentGraph.mockClear();
	storeEntitiesAndRelationships.mockClear();
	vi.spyOn(console, 'warn').mockImplementation(() => {});
	vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterAll(async () => {
	await testClient?.close();
});

describe('an ingest overtaken by retirement', () => {
	it('publishes normally when nothing intervenes', async () => {
		await ingest({ title: 'Notes', content: CONTENT, sourcePath: 'desk_file_f1', sourceType: 'desk', userId: OWNER });
		const [doc] = await docsOf('desk_file_f1');
		expect(doc?.status).toBe('ready');
		expect(doc?.graphMirror).toBe('skipped');
		expect(await chunkCount()).toBeGreaterThan(0);
	});

	it('a source withdrawn mid-ingest is retired, not published, and leaves no chunks', async () => {
		const run = ingest({
			title: 'Notes',
			content: CONTENT,
			sourcePath: 'desk_file_f1',
			sourceType: 'desk',
			userId: OWNER,
			stillWanted: async () => false,
		});
		await expect(run).rejects.toBeInstanceOf(RetrievalError);
		const [doc] = await docsOf('desk_file_f1');
		expect(doc?.status).not.toBe('ready');
		expect(doc?.deletedAt).toBeInstanceOf(Date);
		expect(await chunkCount()).toBe(0);
	});

	it('a retirement that lands between the check and the publish wins: nothing is published', async () => {
		const run = ingest({
			title: 'Notes',
			content: CONTENT,
			sourcePath: 'desk_file_f1',
			sourceType: 'desk',
			userId: OWNER,
			// The unpin commits and its removal runs right after the ingest asked.
			stillWanted: async () => {
				await retireDocuments({ ownerId: OWNER, sourceUri: 'desk_file_f1' });
				return true;
			},
		});
		await expect(run).rejects.toMatchObject({ kind: 'withdrawn' });
		const [doc] = await docsOf('desk_file_f1');
		expect(doc?.deletedAt).toBeInstanceOf(Date);
		expect(await chunkCount()).toBe(0);
	});

	it('a graph write that finishes after its document was retired is cleaned up again', async () => {
		graphHooks.duringMirror = async () => {
			await retireDocuments({ ownerId: OWNER, sourceUri: 'upload_1' });
		};
		// Retired mid-write: the next write phase is refused (no live claim), the ingest reports
		// the withdrawal, and nothing it wrote survives.
		await expect(
			ingest({ title: 'Upload', content: CONTENT, sourcePath: 'upload_1', sourceType: 'upload', userId: OWNER }),
		).rejects.toMatchObject({ kind: 'withdrawn' });
		const [doc] = await docsOf('upload_1');
		expect(doc?.deletedAt).toBeInstanceOf(Date);
		expect(storeEntitiesAndRelationships).not.toHaveBeenCalled();
		// Cleaned twice: at retirement (under the lease: delete, no close), then after the
		// write's outcome reopened the obligation at a new generation (delete, verify, close).
		expect(deleteDocumentGraph).toHaveBeenCalledTimes(2);
		expect(doc?.graphMirror).toBe('removed');
		expect(await chunkCount()).toBe(0);
	});
});
