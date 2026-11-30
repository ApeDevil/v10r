/**
 * Ingestion pipeline: document → chunks → embeddings → Postgres + Neo4j.
 */

import type { LanguageModel } from 'ai';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { getActiveProvider, loadProviderRegistry } from '#lib/server/ai/index.ts';
import { contentHash, derivationKey } from '#lib/server/db/content-hash.ts';
import { db } from '#lib/server/db/index.ts';
import { claimGraphWrite, recordGraphMirror } from '#lib/server/db/retrieval/mutations.ts';
import { chunk, document } from '#lib/server/db/schema/retrieval/index.ts';
import { describeFailure } from '#lib/server/errors/index.ts';
import { graphConfigured } from '#lib/server/graph/index.ts';
import type { IngestEvent, IngestStepEvent, IngestStepId, IngestStepStatus } from '#lib/types/ingest-pipeline.ts';
import type { ChunkLevel } from '#lib/types/turn-trace.ts';
import { chunkDocument } from '../chunk';
import {
	CHUNK_OVERLAP,
	EMBEDDING_INPUT,
	EMBEDDING_MODEL_ID,
	GRAPH_CORPORA,
	GRAPH_WRITE_LEASE_MS,
	MAX_CHUNKS_PER_DOCUMENT,
	PARAGRAPH_CHUNK_TARGET,
	SECTION_CHUNK_TARGET,
	SYSTEM_DOCS_USER_ID,
} from '../config';
import { generateEmbeddings } from '../embed';
import { RetrievalError } from '../errors';
import { chunkingInput } from '../plan';
import { retireDocuments, settleGraphCleanup } from '../retirement';
import type { DocumentSource, IngestableDocument, IngestResult } from '../types';
import { addContextPrefixes } from './contextual-prep';
import { extractEntitiesFromSections } from './entity-extract';
import { storeChunkStructure, storeEntitiesAndRelationships } from './graph-store';

type IngestEmitFn = (event: IngestEvent) => void;

/** Report one pipeline step to the optional listener. */
function emit(
	fn: IngestEmitFn | undefined,
	step: IngestStepId,
	status: IngestStepStatus,
	extra?: { durationMs?: number; error?: string; detail?: Record<string, unknown> },
) {
	if (!fn) return;
	fn({ type: 'ingest:step', step, status, ...extra } as IngestStepEvent);
}

/**
 * Version of this pipeline's own transform: the context-prefix composition and the entity
 * pass below. The chunker, the sizing, the embedding model and the context model are keyed
 * as separate inputs, so this moves only when THIS file changes what it writes.
 */
const INGEST_TRANSFORM = 'retrieval-ingest@1';

/** Corpora written to Neo4j (`GRAPH_CORPORA`); every other source is `skipped`. */
const MIRRORED: ReadonlySet<DocumentSource> = new Set(GRAPH_CORPORA);

/** The ingest was overtaken: its document was retired, or its source withdrawn, mid-flight. */
class IngestWithdrawn extends Error {}

/** Everything the stored rows are derived from, resolved once before any write. */
interface IngestPlan {
	chatModel: LanguageModel | null;
	documentHash: string;
	derivationKey: string;
}

async function planIngest(doc: IngestableDocument): Promise<IngestPlan> {
	if (!doc.content.trim()) {
		throw new RetrievalError('ingestion', 'Document content is empty');
	}
	// Contextual chunk prefixes are optional: no readable connection means plain chunks,
	// never a failed ingest. Which model wrote them (or that none did) is an input — the
	// same text through a different model is a different derivation.
	const registry = await loadProviderRegistry().catch(() => null);
	const active = registry ? getActiveProvider(registry) : null;
	const chatModel = active?.getInstance() ?? null;
	const documentHash = await contentHash(doc.content);
	const key = await derivationKey(INGEST_TRANSFORM, [
		documentHash,
		doc.title,
		chunkingInput({
			sectionTarget: SECTION_CHUNK_TARGET,
			paragraphTarget: PARAGRAPH_CHUNK_TARGET,
			overlap: CHUNK_OVERLAP,
		}),
		EMBEDDING_INPUT,
		chatModel && active ? `${active.id}:${active.modelId}` : 'no-context-model',
	]);
	return { chatModel, documentHash, derivationKey: key };
}

/**
 * Ingest a document into the retrieval system.
 * Pipeline: chunk → contextualize → embed → store PG → extract entities → store Neo4j
 *
 * When `onEvent` is provided, emits pipeline events at each step for real-time UI feedback.
 */
export async function ingest(doc: IngestableDocument, onEvent?: IngestEmitFn): Promise<IngestResult> {
	return runIngest(doc, await planIngest(doc), onEvent);
}

/**
 * Re-derive a document only when its derivation key moved. Same content, title, chunker,
 * embedding model and context model produce the same chunks, so re-embedding them is
 * quota spent for nothing. Returns null when the stored copy is already current.
 */
export async function ingestIfChanged(doc: IngestableDocument, storedKey: string | null): Promise<IngestResult | null> {
	const plan = await planIngest(doc);
	if (storedKey !== null && storedKey === plan.derivationKey) return null;
	return runIngest(doc, plan, undefined);
}

async function runIngest(doc: IngestableDocument, plan: IngestPlan, onEvent?: IngestEmitFn): Promise<IngestResult> {
	const start = performance.now();
	const { chatModel, documentHash } = plan;

	// Ownership is mandatory: user uploads carry doc.userId; system-generated
	// corpora (docs/catalog) fall back to the reserved system owner. This id
	// stamps both the Postgres row and every Neo4j chunk/entity for tenant scoping.
	const ownerId = doc.userId ?? SYSTEM_DOCS_USER_ID;

	// 1. Create document record
	emit(onEvent, 'insert', 'active');
	const insertStart = performance.now();
	const documentId = `doc_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;

	const source = doc.sourceType ?? 'text';
	const mirrored = MIRRORED.has(source) && graphConfigured();
	await db.insert(document).values({
		id: documentId,
		userId: ownerId,
		title: doc.title,
		source,
		sourceUri: doc.sourcePath ?? null,
		status: 'processing',
		contentHash: documentHash,
		derivationKey: plan.derivationKey,
		graphMirror: mirrored ? 'writing' : 'skipped',
	});
	emit(onEvent, 'insert', 'done', {
		durationMs: Math.round(performance.now() - insertStart),
		detail: { documentId },
	});

	try {
		// 2. Chunk the document
		emit(onEvent, 'chunk', 'active');
		const chunkStart = performance.now();
		const { parents, children: allChildren } = await chunkDocument(doc.content);
		const children = allChildren.slice(0, MAX_CHUNKS_PER_DOCUMENT);
		emit(onEvent, 'chunk', 'done', {
			durationMs: Math.round(performance.now() - chunkStart),
			detail: { parents: parents.length, children: children.length },
		});

		// 3. Add context prefixes to child chunks
		emit(onEvent, 'contextual_prep', 'active');
		const ctxStart = performance.now();
		const contextualizedChildren = await addContextPrefixes(chatModel, doc.title, children);
		emit(onEvent, 'contextual_prep', 'done', {
			durationMs: Math.round(performance.now() - ctxStart),
			detail: { childrenProcessed: contextualizedChildren.length },
		});

		// 4. Generate embeddings for all child chunks (batch)
		emit(onEvent, 'embed', 'active');
		const embedStart = performance.now();
		const textsToEmbed = contextualizedChildren.map((c) =>
			c.contextPrefix ? `${c.contextPrefix}\n${c.content}` : c.content,
		);
		const embeddings = await generateEmbeddings(textsToEmbed);
		emit(onEvent, 'embed', 'done', {
			durationMs: Math.round(performance.now() - embedStart),
			detail: { vectors: embeddings.length, model: EMBEDDING_MODEL_ID },
		});

		// 5. Store chunks in Postgres
		emit(onEvent, 'pg_upsert', 'active');
		const pgStart = performance.now();
		const allChunks: Array<{
			id: string;
			documentId: string;
			userId: string;
			parentId: string | null;
			level: ChunkLevel;
			position: number;
			content: string;
			contextPrefix: string | null;
			tokenCount: number;
			contentHash: string;
			embeddingModelId: string | null;
			embedding: number[] | null;
		}> = [];

		// Parents (no embeddings — they're context containers)
		for (const parent of parents) {
			allChunks.push({
				id: parent.id,
				documentId,
				userId: ownerId,
				parentId: null,
				level: parent.level,
				position: parent.position,
				content: parent.content,
				contextPrefix: null,
				tokenCount: parent.tokenCount,
				contentHash: parent.contentHash,
				embeddingModelId: null,
				embedding: null,
			});
		}

		// Children (with embeddings)
		for (let i = 0; i < contextualizedChildren.length; i++) {
			const child = contextualizedChildren[i];
			allChunks.push({
				id: child.id,
				documentId,
				userId: ownerId,
				parentId: child.parentId ?? null,
				level: child.level,
				position: child.position,
				content: child.content,
				contextPrefix: child.contextPrefix ?? null,
				tokenCount: child.tokenCount,
				contentHash: child.contentHash,
				embeddingModelId: EMBEDDING_MODEL_ID,
				embedding: embeddings[i] ?? null,
			});
		}

		const totalTokens = allChunks.reduce((sum, c) => sum + c.tokenCount, 0);
		// Publish only a copy that is still wanted and still live. The chunks and the publish
		// commit together, conditional on the document being live: a source withdrawn or a
		// document retired while this ingest ran never becomes retrievable, not even briefly,
		// and a retirement that races the commit waits on the row lock and then takes it.
		if (doc.stillWanted && !(await doc.stillWanted())) throw new IngestWithdrawn();
		const BATCH_SIZE = 50;
		await db.transaction(async (tx) => {
			const published = await tx
				.update(document)
				.set({
					status: 'ready',
					totalChunks: allChunks.length,
					totalTokens,
					updatedAt: new Date(),
				})
				.where(and(eq(document.id, documentId), isNull(document.deletedAt)))
				.returning({ id: document.id });
			if (published.length === 0) throw new IngestWithdrawn();
			for (let i = 0; i < allChunks.length; i += BATCH_SIZE) {
				await tx
					.insert(chunk)
					.values(allChunks.slice(i, i + BATCH_SIZE))
					.onConflictDoNothing();
			}
		});
		emit(onEvent, 'pg_upsert', 'done', {
			durationMs: Math.round(performance.now() - pgStart),
			detail: { chunks: allChunks.length, totalTokens },
		});

		// 6. Store chunk structure in Neo4j (only for a corpus with a graph consumer). Each
		// write phase first claims the write lease, which only a LIVE document grants: once the
		// document is retired the writer writes nothing more, and whatever it wrote before is
		// settled through the cleanup obligation (`settleMirror`).
		let entityCount = 0;
		if (mirrored)
			try {
				if (!(await claimGraphWrite(documentId, GRAPH_WRITE_LEASE_MS))) throw new IngestWithdrawn();
				emit(onEvent, 'graph_mirror', 'active');
				const mirrorStart = performance.now();
				await storeChunkStructure(documentId, parents, contextualizedChildren, ownerId);
				emit(onEvent, 'graph_mirror', 'done', {
					durationMs: Math.round(performance.now() - mirrorStart),
					detail: { parents: parents.length, children: contextualizedChildren.length },
				});

				// 7. Extract entities from parent chunks and store in Neo4j
				emit(onEvent, 'entity_extract', 'active');
				const entStart = performance.now();
				const extraction = await extractEntitiesFromSections(
					parents.map((p) => p.content),
					chatModel,
				);

				const chunkEntityMap: Array<{ chunkPgId: string; entityName: string; confidence: number }> = [];
				for (const child of contextualizedChildren) {
					for (const entity of extraction.entities) {
						if (child.content.toLowerCase().includes(entity.name.toLowerCase())) {
							chunkEntityMap.push({
								chunkPgId: child.id,
								entityName: entity.name,
								confidence: 0.8,
							});
						}
					}
				}

				// The extraction is a model call and may outlast the first lease: claim again.
				if (!(await claimGraphWrite(documentId, GRAPH_WRITE_LEASE_MS))) throw new IngestWithdrawn();
				const graphResult = await storeEntitiesAndRelationships(documentId, extraction, chunkEntityMap, ownerId);
				entityCount = graphResult.entityCount;
				emit(onEvent, 'entity_extract', 'done', {
					durationMs: Math.round(performance.now() - entStart),
					detail: { entities: entityCount, relationships: extraction.relationships.length },
				});
				await settleMirror(documentId, 'written');
			} catch (err) {
				// Graph storage is non-critical for answering, but its outcome is recorded: a failed
				// write may have left data behind, and retirement must still find and remove it.
				await settleMirror(documentId, 'failed');
				if (err instanceof IngestWithdrawn) throw err;
				// Logged as the safe diagnostic; the pipeline view gets a fixed text, never the driver's.
				console.error(`[retrieval:ingest] Neo4j storage failed ${describeFailure(err)}`);
				emit(onEvent, 'graph_mirror', 'error', { error: 'graph storage failed' });
				emit(onEvent, 'entity_extract', 'skipped');
			}
		else {
			emit(onEvent, 'graph_mirror', 'skipped');
			emit(onEvent, 'entity_extract', 'skipped');
		}

		const durationMs = Math.round(performance.now() - start);
		const result: IngestResult = {
			documentId,
			chunkCount: allChunks.length,
			entityCount,
			durationMs,
		};

		if (onEvent) {
			onEvent({ type: 'ingest:done', ...result });
		}

		return result;
	} catch (err) {
		if (err instanceof IngestWithdrawn) {
			// Overtaken: retire this copy through the one door (idempotent if it was retired
			// already), which also removes the chunks written above.
			await retireDocuments({ ownerId, documentId });
			throw new RetrievalError('withdrawn', 'The source was withdrawn during ingestion');
		}
		// Mark document as errored AND remove any partial chunks: an errored document
		// keeps no chunks (retrieval also reads only ready, live documents). A graph write that
		// never finished is recorded as such (`failed`), never left reading `writing`.
		await db.delete(chunk).where(eq(chunk.documentId, documentId));
		await db
			.update(document)
			.set({
				graphMirror: sql`CASE WHEN ${document.graphMirror} = 'writing' THEN 'failed'::retrieval.document_graph_mirror ELSE ${document.graphMirror} END`,
				graphWriteLeaseUntil: null,
				status: 'error',
				// Persisted and shown in the documents list: the safe diagnostic, never a provider's text.
				errorMessage: `Ingestion failed (${describeFailure(err)})`,
				updatedAt: new Date(),
			})
			.where(eq(document.id, documentId));

		throw err;
	}
}

/**
 * Record the graph write's outcome. If the document was retired while the graph was being
 * written, the write may have landed after a cleanup ran: the obligation is reopened and
 * settled again here, so a slow ingest cannot leave retired content in the graph.
 */
async function settleMirror(documentId: string, outcome: 'written' | 'failed'): Promise<void> {
	if (!(await recordGraphMirror(documentId, outcome))) await settleGraphCleanup(documentId);
}
