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
const embedCalls = { count: 0 };
vi.mock('#lib/server/retrieval/embed.ts', async () => {
	const { EMBEDDING_DIMENSIONS } = await import('#lib/server/retrieval/config.ts');
	return {
		generateEmbeddings: async (texts: string[]) => {
			embedCalls.count++;
			return texts.map(() => Array(EMBEDDING_DIMENSIONS).fill(0.01));
		},
	};
});
/** How many sections the fake extraction fails on (a partial extraction). */
const extraction = { failedSections: 0 };
vi.mock('#lib/server/retrieval/ingest/entity-extract.ts', () => ({
	extractEntitiesFromSections: async () => ({
		entities: [],
		relationships: [],
		failedSections: extraction.failedSections,
	}),
}));

/** Graph fake: configured, and able to run a hook in the middle of the mirror write. */
const graphHooks = { duringMirror: null as null | (() => Promise<void>) };
const deleteDocumentGraph = vi.fn(async () => {});
const storeEntitiesAndRelationships = vi.fn(async () => ({ entityCount: 0, relationshipCount: 0 }));
vi.mock('#lib/server/graph/index.ts', async () => ({
	graphConfigured: () => true,
	Neo4jError: (await import('#lib/server/graph/errors.ts')).Neo4jError,
	...(await import('#lib/server/graph/retrieval/mutations.ts')),
}));
vi.mock('#lib/server/graph/retrieval/mutations.ts', () => ({
	batchCreateChunks: async () => {
		await graphHooks.duringMirror?.();
	},
	storeDocumentGraph: storeEntitiesAndRelationships,
	graphWriteWindow: () => ({ remainingMs: () => 60_000 }),
	deleteDocumentGraph,
	documentGraphRemains: async () => ({ chunks: 0, entities: 0, relationships: 0 }),
}));

const { db } = await import('#lib/server/db/index.ts');
const { INGEST_TRANSFORM, ingest, ingestIfChanged, retryGraphDerivation, derivationDecision } = await import('./index');
const { retireDocuments } = await import('../retirement');
const { RetrievalError } = await import('../errors');
const { Neo4jError } = await import('#lib/server/graph/errors.ts');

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
	extraction.failedSections = 0;
	embedCalls.count = 0;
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

describe('derivation identity (R-2, R-12)', () => {
	it('decides from the intended inputs, the outcome and the graph separately', () => {
		const stored = { id: 'd', derivationKey: 'k', derivationOutcome: 'complete' as const, graphMirror: 'written' };
		expect(derivationDecision(stored, 'k')).toBe('current');
		expect(derivationDecision(stored, 'k2')).toBe('derive');
		expect(derivationDecision(null, 'k')).toBe('derive');
		expect(derivationDecision({ ...stored, derivationKey: null }, 'k')).toBe('derive');
		expect(derivationDecision({ ...stored, derivationOutcome: 'degraded' }, 'k')).toBe('derive');
		expect(derivationDecision({ ...stored, graphMirror: 'failed' }, 'k')).toBe('derive_graph');
		// A legacy copy's unknown outcome is not re-embedded for its own sake.
		expect(derivationDecision({ ...stored, derivationOutcome: null }, 'k')).toBe('current');
	});

	it('stores the output pinned for this INGEST_TRANSFORM: every section, the first 50 paragraphs, embedded', async () => {
		const long = Array.from({ length: 70 }, (_, i) => `## Part ${i}\n\n${`word${i} `.repeat(160)}`).join('\n\n');
		const { documentId } = await ingest({ title: 'Long', content: long, sourceType: 'desk', userId: OWNER });
		const rows = await db
			.select({ level: chunk.level, embedding: chunk.embedding, contextPrefix: chunk.contextPrefix })
			.from(chunk)
			.where(eq(chunk.documentId, documentId));
		const paragraphs = rows.filter((r) => r.level === 'paragraph');
		const sections = rows.filter((r) => r.level === 'section');
		expect({ transform: INGEST_TRANSFORM, paragraphs: paragraphs.length }).toEqual({
			transform: 'retrieval-ingest@1',
			paragraphs: 50,
		});
		expect(sections.length).toBeGreaterThan(0);
		expect(sections.every((r) => r.embedding === null && r.contextPrefix === null)).toBe(true);
		expect(paragraphs.every((r) => r.embedding !== null && r.contextPrefix === 'From "Long":')).toBe(true);
	});

	it('ingests an unchanged document once: the stored key skips it, a moved title derives it again', async () => {
		const doc = {
			title: 'Notes',
			content: CONTENT,
			sourcePath: 'desk_file_k',
			sourceType: 'desk',
			userId: OWNER,
		} as const;
		const first = await ingestIfChanged(doc, null);
		const [stored] = await db
			.select()
			.from(document)
			.where(eq(document.id, first?.documentId ?? ''));
		const embedsBefore = embedCalls.count;

		expect(await ingestIfChanged(doc, stored ?? null)).toBeNull();
		expect(embedCalls.count).toBe(embedsBefore);
		expect(await ingestIfChanged({ ...doc, title: 'Renamed' }, stored ?? null)).not.toBeNull();
	});

	it('a partial entity extraction publishes the chunks but records the graph as failed, never written', async () => {
		extraction.failedSections = 1;
		const { documentId } = await ingest({
			title: 'Up',
			content: CONTENT,
			sourcePath: 'up_1',
			sourceType: 'upload',
			userId: OWNER,
		});
		const [row] = await db
			.select({ status: document.status, graphMirror: document.graphMirror, outcome: document.derivationOutcome })
			.from(document)
			.where(eq(document.id, documentId));
		expect(row).toEqual({ status: 'ready', graphMirror: 'failed', outcome: 'complete' });
		expect(storeEntitiesAndRelationships).not.toHaveBeenCalled();
	});

	it('an unchanged document whose graph failed derives its graph again from the stored chunks, without embedding', async () => {
		extraction.failedSections = 1;
		const { documentId } = await ingest({
			title: 'Up',
			content: CONTENT,
			sourcePath: 'up_2',
			sourceType: 'upload',
			userId: OWNER,
		});
		extraction.failedSections = 0;
		const embedsBefore = embedCalls.count;
		const retried = await retryGraphDerivation(documentId);
		expect(retried?.documentId).toBe(documentId);
		expect(embedCalls.count).toBe(embedsBefore);
		const [row] = await db
			.select({ graphMirror: document.graphMirror })
			.from(document)
			.where(eq(document.id, documentId));
		expect(row?.graphMirror).toBe('written');
		// Nothing to retry on a written graph.
		expect(await retryGraphDerivation(documentId)).toBeNull();
	});
});

/** How a failed graph write ended decides whether its settle deadline stands. */
describe('a failed graph write records what is known about it', () => {
	const mirrorOf = async (documentId: string) =>
		(
			await db
				.select({ graphMirror: document.graphMirror, lease: document.graphWriteLeaseUntil })
				.from(document)
				.where(eq(document.id, documentId))
		)[0];

	it('a lost answer (client timeout) is uncertain: failed, lease kept, and no retry before the deadline', async () => {
		storeEntitiesAndRelationships.mockRejectedValueOnce(new Neo4jError('timeout', 'timed out'));
		const { documentId } = await ingest({
			title: 'Up',
			content: CONTENT,
			sourcePath: 'up_lost',
			sourceType: 'upload',
			userId: OWNER,
		});
		const row = await mirrorOf(documentId);
		expect(row?.graphMirror).toBe('failed');
		expect(row?.lease).toBeInstanceOf(Date);
		expect(await retryGraphDerivation(documentId)).toBeNull();
	});

	it('an answered refusal is a confirmed failure: failed, lease released, retryable at once', async () => {
		storeEntitiesAndRelationships.mockRejectedValueOnce(
			new Neo4jError('constraint', 'refused', 'Neo.ClientError.Schema.ConstraintValidationFailed', true),
		);
		const { documentId } = await ingest({
			title: 'Up',
			content: CONTENT,
			sourcePath: 'up_refused',
			sourceType: 'upload',
			userId: OWNER,
		});
		expect(await mirrorOf(documentId)).toEqual({ graphMirror: 'failed', lease: null });
		expect((await retryGraphDerivation(documentId))?.documentId).toBe(documentId);
	});
});
