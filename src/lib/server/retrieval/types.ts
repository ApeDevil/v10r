import type { EmbeddingConnection } from '#lib/server/ai/index.ts';
import type { documentSourceEnum } from '#lib/server/db/schema/retrieval/document.ts';
import type { ChunkLevel } from '#lib/types/turn-trace.ts';

/** A retrieved chunk with relevance metadata */
export interface RankedChunk {
	chunkId: string;
	documentId: string;
	documentTitle: string;
	content: string;
	score: number;
	source: 'vector' | 'bm25' | 'graph';
	tier: 1 | 2 | 3;
	/**
	 * The chunk's place in its document, the document's source location and the public
	 * resource it indexes — carried so a turn can record where a candidate came from and what
	 * it can cite without a second read. Tier 1 fills them; the parent-child and graph tiers
	 * do not yet. The chunk is the supporting fragment, the document the indexed copy, the
	 * resource key the cited thing (R-5, R-11).
	 */
	parentId?: string | null;
	level?: ChunkLevel;
	position?: number;
	contentHash?: string;
	sourceUri?: string | null;
	resourceKey?: string | null;
}

/** What the retrieval retrieval system returns */
export interface RetrievalResult {
	chunks: RankedChunk[];
	entities: RetrievedEntity[];
	tierUsed: (1 | 2 | 3)[];
	durationMs: number;
}

/** Entity context from graph traversal */
export interface RetrievedEntity {
	elementId: string;
	name: string;
	type: string;
	related: Array<{ elementId: string; name: string }>;
}

/** Options for retrieve() */
export interface RetrievalOptions {
	/** Whose corpus is searched: the tenant boundary. */
	userId: string;
	/**
	 * Whose daily AI budget pays for the query embedding: the person asking, which is not the
	 * corpus owner when a turn searches the system docs. Unused when `queryEmbedding` is given.
	 */
	budgetId: string;
	/**
	 * The query embedding is optional work (`EmbeddingBudget.optional`): refused, never run on this
	 * instance's own count, when the shared budget cannot be read. An anonymous showcase sets it;
	 * a chat turn's grounding does not. Unused when `queryEmbedding` is given.
	 */
	optional?: boolean;
	maxChunks?: number;
	tiers?: (1 | 2 | 3)[];
	graphDepth?: number;
	/**
	 * Restrict to documents of one source (`'desk'`, `'docs'`, …). The `user_id` filter is
	 * the tenant boundary; this is the CORPUS boundary inside a tenant — the deskbot must not
	 * answer from the same user's web uploads. Absent = every source the user owns.
	 */
	source?: DocumentSource;
	/**
	 * Precomputed query embedding (RETRIEVAL_QUERY task type, EMBEDDING_DIMENSIONS dims).
	 * When provided, the vector tiers reuse it INSTEAD of calling generateEmbedding —
	 * lets a caller embed a query once and share the vector across retrieve() and other
	 * consumers (a chatbot turn's grounding lane and its search tool) to halve embed quota.
	 * The keyword/BM25 path still keys off the `query` string; only the dense vector is reused.
	 */
	queryEmbedding?: number[];
	/**
	 * The request's already-opened Google connection for the query embed (the guard's
	 * registry carries it). Absent → `generateEmbedding` reads the provider row itself.
	 * Irrelevant when `queryEmbedding` is supplied.
	 */
	embeddingConnection?: EmbeddingConnection;
}

/** Where a retrieval document came from: `retrieval.document.source`'s own values. */
export type DocumentSource = (typeof documentSourceEnum.enumValues)[number];

/** Input for the ingestion pipeline */
export interface IngestableDocument {
	title: string;
	content: string;
	sourcePath?: string;
	sourceType?: DocumentSource;
	userId?: string;
	/**
	 * Asked just before the ingest publishes the copy: false means the source was withdrawn
	 * while it was being derived (a Desk file unpinned or deleted), and the copy is retired
	 * instead of published. Omit for a source that cannot be withdrawn mid-ingest.
	 */
	stillWanted?: () => Promise<boolean>;
}

/** Result from ingestion */
export interface IngestResult {
	documentId: string;
	chunkCount: number;
	entityCount: number;
	durationMs: number;
}

/** A chunk before it has an embedding (used during ingestion) */
export interface RawChunk {
	id: string;
	content: string;
	contextPrefix?: string;
	level: 'paragraph' | 'section';
	position: number;
	tokenCount: number;
	contentHash: string;
	parentId?: string;
}
