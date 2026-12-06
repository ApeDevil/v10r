/**
 * Ingestion pipeline: document → chunks → embeddings → Postgres + Neo4j.
 */

import type { LanguageModel } from 'ai';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { getActiveProvider, loadProviderRegistry } from '#lib/server/ai/index.ts';
import { contentHash, derivationKey } from '#lib/server/db/content-hash.ts';
import { db } from '#lib/server/db/index.ts';
import {
	claimGraphWrite,
	type GraphWriteOutcome,
	recordGraphMirror,
	reopenFailedGraphWrite,
} from '#lib/server/db/retrieval/mutations.ts';
import { chunk, document } from '#lib/server/db/schema/retrieval/index.ts';
import { describeFailure } from '#lib/server/errors/index.ts';
import { type GraphWriteWindow, graphConfigured, graphWriteWindow, Neo4jError } from '#lib/server/graph/index.ts';
import type { IngestEvent, IngestStepEvent, IngestStepId, IngestStepStatus } from '#lib/types/ingest-pipeline.ts';
import type { ChunkLevel } from '#lib/types/turn-trace.ts';
import { GRAPH_WRITE_SETTLE_MS } from '../../retrieval-shared/graph-write-config';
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
import type { DocumentSource, IngestableDocument, IngestResult, RawChunk } from '../types';
import { addContextPrefixes } from './contextual-prep';
import { extractEntitiesFromSections } from './entity-extract';
import { storeChunkNodes, storeEntitiesAndRelationships } from './graph-store';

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

/** The stored copy a re-derivation decision reads: what it was asked to be, and how it went. */
export interface StoredDerivation {
	id: string;
	derivationKey: string | null;
	derivationOutcome: 'complete' | 'degraded' | null;
	graphMirror: string | null;
}

/**
 * What a stored copy needs (R-2, R-12): nothing (`current`), a full derivation (`derive`: the
 * inputs moved, the copy is degraded, or there is no ready copy), or only its graph again
 * (`derive_graph`: the chunks are current but the graph derivation failed). The key holds the
 * intended inputs only; the outcome never enters it, so it decides nothing about execution.
 * A legacy copy's unknown outcome (null) is not re-derived for its own sake: that would spend
 * the whole corpus's embeddings to learn nothing; its next input change derives it.
 */
export function derivationDecision(
	stored: StoredDerivation | null,
	plannedKey: string,
): 'current' | 'derive' | 'derive_graph' {
	if (!stored || stored.derivationKey === null || stored.derivationKey !== plannedKey) return 'derive';
	if (stored.derivationOutcome === 'degraded') return 'derive';
	if (stored.graphMirror === 'failed') return 'derive_graph';
	return 'current';
}

/**
 * Re-derive a document only when it needs it (`derivationDecision`). Same content, title,
 * chunker, embedding model and context model produce the same chunks, so re-embedding them is
 * quota spent for nothing. Returns null when the stored copy is already current. `stored` is
 * the READY copy (an errored ingest also stored its key, and matching it would skip its retry).
 */
export async function ingestIfChanged(
	doc: IngestableDocument,
	stored: StoredDerivation | null,
): Promise<IngestResult | null> {
	const plan = await planIngest(doc);
	const decision = derivationDecision(stored, plan.derivationKey);
	if (decision === 'current') return null;
	if (decision === 'derive_graph' && stored) {
		const retried = await retryGraphDerivation(stored.id);
		if (retried) return retried;
	}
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
		const prepared = await addContextPrefixes(chatModel, doc.title, children, ownerId);
		const contextualizedChildren = prepared.chunks;
		emit(onEvent, 'contextual_prep', 'done', {
			durationMs: Math.round(performance.now() - ctxStart),
			detail: { childrenProcessed: contextualizedChildren.length, fellBack: prepared.fellBack },
		});

		// 4. Generate embeddings for all child chunks (batch)
		emit(onEvent, 'embed', 'active');
		const embedStart = performance.now();
		const textsToEmbed = contextualizedChildren.map((c) =>
			c.contextPrefix ? `${c.contextPrefix}\n${c.content}` : c.content,
		);
		const embeddings = await generateEmbeddings(textsToEmbed, { budgetId: ownerId });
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
					// What actually happened, beside what was asked (the key): a prefix the model
					// did not write makes the copy usable but degraded, and the next run derives again.
					derivationOutcome: prepared.fellBack > 0 ? 'degraded' : 'complete',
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

		// 6–7. The graph derivation (only for a corpus with a graph consumer), recorded apart from
		// the document's own outcome: a failed or partial graph is `failed`, never `written`.
		let entityCount = 0;
		if (mirrored) {
			entityCount = await deriveGraph(
				{ documentId, ownerId, sections: parents.map((p) => p.content), chunks: contextualizedChildren },
				chatModel,
				onEvent,
			);
		} else {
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
		// never finished is recorded as such (`failed`), never left reading `writing`; its lease is
		// kept, because nothing here proves its statements stopped (R-1).
		await db.delete(chunk).where(eq(chunk.documentId, documentId));
		await db
			.update(document)
			.set({
				graphMirror: sql`CASE WHEN ${document.graphMirror} = 'writing' THEN 'failed'::retrieval.document_graph_mirror ELSE ${document.graphMirror} END`,
				status: 'error',
				// Persisted and shown in the documents list: the safe diagnostic, never a provider's text.
				errorMessage: `Ingestion failed (${describeFailure(err)})`,
				updatedAt: new Date(),
			})
			.where(eq(document.id, documentId));

		throw err;
	}
}

/** One document's graph derivation inputs: its sections and the chunks mentions anchor on. */
interface GraphDerivation {
	documentId: string;
	ownerId: string;
	sections: string[];
	chunks: Array<Pick<RawChunk, 'id' | 'level' | 'content'>>;
}

/** The graph derivation did not produce every section's extraction: never recorded as written. */
class GraphDerivationIncomplete extends Error {}

/**
 * Claim one write phase's lease and return its authorization window, or null when the document
 * was retired meanwhile. The window is measured from before the claim was sent, so it ends no
 * later than the lease the database granted.
 */
async function openGraphWrite(documentId: string): Promise<GraphWriteWindow | null> {
	const openedAt = performance.now();
	if (!(await claimGraphWrite(documentId, GRAPH_WRITE_LEASE_MS))) return null;
	return graphWriteWindow(openedAt, GRAPH_WRITE_LEASE_MS);
}

/**
 * How a failed derivation ended. `failed` only when every statement sent is known to have
 * ended: the server answered, or the failure came before or between statements. Anything else
 * may still be running in Neo4j and is `uncertain`: its lease, and so the settle margin, stays.
 */
function failedWriteOutcome(err: unknown): 'failed' | 'uncertain' {
	if (err instanceof IngestWithdrawn || err instanceof GraphDerivationIncomplete) return 'failed';
	if (err instanceof Neo4jError) return err.answered ? 'failed' : 'uncertain';
	return 'uncertain';
}

/**
 * Derive one document's graph: chunk nodes, then entities, relationships and mentions. Each
 * write phase first claims the write lease, which only a LIVE document grants: once the
 * document is retired the writer writes nothing more, and whatever it wrote before is settled
 * through the cleanup obligation (`settleMirror`). Returns the entity count; a failure is
 * recorded as `failed` (retryable from the stored chunks, `retryGraphDerivation`) and swallowed,
 * because the graph is not needed to answer.
 */
async function deriveGraph(
	input: GraphDerivation,
	chatModel: LanguageModel | null,
	onEvent?: IngestEmitFn,
): Promise<number> {
	const { documentId, ownerId } = input;
	try {
		const mirrorWindow = await openGraphWrite(documentId);
		if (!mirrorWindow) throw new IngestWithdrawn();
		emit(onEvent, 'graph_mirror', 'active');
		const mirrorStart = performance.now();
		await storeChunkNodes(documentId, input.chunks, ownerId, mirrorWindow);
		emit(onEvent, 'graph_mirror', 'done', {
			durationMs: Math.round(performance.now() - mirrorStart),
			detail: { chunks: input.chunks.length },
		});

		emit(onEvent, 'entity_extract', 'active');
		const entStart = performance.now();
		const extraction = await extractEntitiesFromSections(input.sections, chatModel, ownerId);
		// A section the model failed on leaves the graph partial: nothing of it is published as
		// derived, and the document stays retryable.
		if (extraction.failedSections > 0) throw new GraphDerivationIncomplete();

		const chunkEntityMap: Array<{ chunkPgId: string; entityName: string; confidence: number }> = [];
		for (const c of input.chunks) {
			for (const entity of extraction.entities) {
				if (c.content.toLowerCase().includes(entity.name.toLowerCase())) {
					chunkEntityMap.push({ chunkPgId: c.id, entityName: entity.name, confidence: 0.8 });
				}
			}
		}

		// The extraction is a model call and may outlast the first lease: claim again.
		const entityWindow = await openGraphWrite(documentId);
		if (!entityWindow) throw new IngestWithdrawn();
		const graphResult = await storeEntitiesAndRelationships(
			documentId,
			extraction,
			chunkEntityMap,
			ownerId,
			entityWindow,
		);
		emit(onEvent, 'entity_extract', 'done', {
			durationMs: Math.round(performance.now() - entStart),
			detail: { entities: graphResult.entityCount, relationships: extraction.relationships.length },
		});
		await settleMirror(documentId, 'written');
		return graphResult.entityCount;
	} catch (err) {
		// A failed write may have left data behind: retirement must still find and remove it. A
		// lost answer leaves the write uncertain, and its settle deadline stands.
		await settleMirror(documentId, failedWriteOutcome(err));
		if (err instanceof IngestWithdrawn) throw err;
		// Logged as the safe diagnostic; the pipeline view gets a fixed text, never the driver's.
		const what = err instanceof GraphDerivationIncomplete ? 'entity extraction incomplete' : describeFailure(err);
		console.error(`[retrieval:ingest] graph derivation failed ${what}`);
		emit(onEvent, 'graph_mirror', 'error', { error: 'graph storage failed' });
		emit(onEvent, 'entity_extract', 'skipped');
		return 0;
	}
}

/**
 * Derive the graph again for a live, ready document whose graph derivation failed, from the
 * chunks Postgres already holds: no re-chunking, no re-embedding. Null when the document is not
 * a live, ready graph document whose graph is `failed`.
 */
export async function retryGraphDerivation(documentId: string): Promise<IngestResult | null> {
	const start = performance.now();
	const [row] = await db
		.select({ ownerId: document.userId, source: document.source, totalChunks: document.totalChunks })
		.from(document)
		.where(eq(document.id, documentId));
	if (!row || !MIRRORED.has(row.source) || !graphConfigured()) return null;
	// Never while a previous attempt's statements may still land (R-1).
	if (!(await reopenFailedGraphWrite(documentId, GRAPH_WRITE_SETTLE_MS))) return null;
	const rows = await db
		.select({ id: chunk.id, level: chunk.level, content: chunk.content })
		.from(chunk)
		.where(eq(chunk.documentId, documentId))
		.orderBy(chunk.position);
	const registry = await loadProviderRegistry().catch(() => null);
	const chatModel = (registry ? getActiveProvider(registry) : null)?.getInstance() ?? null;
	const entityCount = await deriveGraph(
		{
			documentId,
			ownerId: row.ownerId,
			sections: rows.filter((c) => c.level === 'section').map((c) => c.content),
			// The children mentions anchor on: the paragraph chunks the ingest wrote.
			chunks: rows.flatMap((c) => (c.level === 'paragraph' ? [{ ...c, level: c.level }] : [])),
		},
		chatModel,
	).catch((err: unknown) => {
		if (err instanceof IngestWithdrawn) return 0;
		throw err;
	});
	return { documentId, chunkCount: row.totalChunks, entityCount, durationMs: Math.round(performance.now() - start) };
}

/**
 * Record the graph write's outcome. If the document was retired while the graph was being
 * written, the write may have landed after a cleanup ran: the obligation is reopened and
 * settled again here, so a slow ingest cannot leave retired content in the graph.
 */
async function settleMirror(documentId: string, outcome: GraphWriteOutcome): Promise<void> {
	if (!(await recordGraphMirror(documentId, outcome))) await settleGraphCleanup(documentId);
}
