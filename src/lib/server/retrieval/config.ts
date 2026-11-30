/**
 * Retrieval policy — corpus identity, fusion/ranking constants, and the rate limits on
 * the ingest and search endpoints.
 *
 * Embedding model identity and chunk sizing are NOT here: they live in the dependency-free
 * `retrieval-shared/embed-config` leaf so the standalone Bun ingest scripts can import the same
 * values by relative path. Never re-declare them.
 */

import type { DocumentSource } from './types';

// Docs corpus (project documentation retrieval)

/**
 * Reserved system user that owns every ingested project-documentation row. Each
 * The retrieval query hard-filters `user_id`, so docs must be owned by a real,
 * stable user id the orchestrator can substitute when querying the docs corpus.
 */
export const SYSTEM_DOCS_USER_ID = 'system-docs';

/** Reserved collection holding the project-documentation corpus (and its corpus map). */
export const PROJECT_DOCS_COLLECTION_ID = 'project-docs';

/**
 * Canonical path prefix of the generated pattern pages (`docs/pattern-library/`, built from the
 * registry). They render for humans at /docs but are not part of the docs corpus: an embedded
 * copy cannot follow the registry digest, so it would answer with obsolete pattern text
 * (finding R-3). Pattern questions go to the live registry tool (`search_pattern_library`). The
 * docs ingest leaves them out, and the docs read path refuses rows still carrying this path.
 */
export const PATTERN_PAGES_DOCS_PATH = '/docs/pattern-library/';

/**
 * Corpora mirrored into Neo4j. A graph representation needs a consumer: tier 3 and the graph
 * views read user uploads and the API/text corpora. The Desk profile retrieves with tiers 1–2
 * only, and the docs corpus has no graph reader, so neither is mirrored (`graph_mirror =
 * 'skipped'`). Graph reads admit only facts a live document of one of these corpora supports, so
 * a document of any other source never shows in the graph, whatever an older ingest left there.
 */
export const GRAPH_CORPORA = ['upload', 'web', 'text', 'api'] as const satisfies readonly DocumentSource[];

/**
 * How long a claimed graph write may run (the write lease, `graph_write_lease_until`). Longer
 * than any one write phase can take (each Neo4j statement times out at 30 s, a phase runs a
 * handful) and than a serverless function may live, so a writer that still holds its lease is
 * the only one that can still write. A cleanup never closes an obligation under a live lease.
 */
export const GRAPH_WRITE_LEASE_MS = 10 * 60_000;

/** Maximum chunks injected into prompt context */
export const MAX_CONTEXT_CHUNKS = 5;

/** Graph traversal hard limit (hops) */
export const MAX_GRAPH_HOPS = 2;

/** Reciprocal rank fusion constant */
export const RRF_K = 60;

/** Over-fetch multiplier for pre-fusion retrieval */
export const OVERFETCH_MULTIPLIER = 3;

/** Maximum child chunks per document (limits LLM calls during ingestion) */
export const MAX_CHUNKS_PER_DOCUMENT = 50;

/** Ingest endpoint rate limit: requests per window */
export const INGEST_RATE_LIMIT_MAX = 5;

/** Ingest endpoint rate limit: window duration */
export const INGEST_RATE_LIMIT_WINDOW = '1h';

/** Search endpoint rate limit: requests per window */
export const SEARCH_RATE_LIMIT_MAX = 30;

/** Search endpoint rate limit: window duration */
export const SEARCH_RATE_LIMIT_WINDOW = '1m';

/**
 * Re-exported, not re-declared. `retrieval-shared/embed-config` is the single declaration —
 * it stays dependency-free so the standalone Bun ingest scripts can import it by
 * relative path — and this line gives retrieval code one place to look.
 */
export {
	CHUNK_OVERLAP,
	EMBEDDING_DIMENSIONS,
	EMBEDDING_INPUT,
	EMBEDDING_MODEL,
	EMBEDDING_MODEL_ID,
	PARAGRAPH_CHUNK_TARGET,
	SECTION_CHUNK_TARGET,
} from '../retrieval-shared/embed-config';
