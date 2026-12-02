/**
 * corpus-identity — the reserved owner and collection of the system docs corpus, and the page
 * path of the generated pattern pages it never holds. Dependency-free like `embed-config`, so
 * the app (through `retrieval/config.ts`) and the Bun ingest script read ONE declaration.
 */

/**
 * Reserved system user that owns every ingested project-documentation row. The retrieval
 * query hard-filters `user_id`, so docs must be owned by a real, stable user id the
 * orchestrator can substitute when querying the docs corpus.
 */
export const SYSTEM_DOCS_USER_ID = 'system-docs';

/** Reserved collection holding the project-documentation corpus (and its corpus map). */
export const PROJECT_DOCS_COLLECTION_ID = 'project-docs';

/**
 * Canonical path prefix of the generated pattern pages (`docs/pattern-library/`, built from the
 * registry). They render for humans at /docs but are not part of the docs corpus: an embedded
 * copy cannot follow the registry digest, so it would answer with obsolete pattern text
 * (finding R-3). Pattern questions go to the live registry tool (`search_pattern_library`). The
 * docs ingest leaves them out (`GENERATED_DOCS_SECTIONS`), and the docs read path refuses rows
 * still carrying this path or its resource key.
 */
export const PATTERN_PAGES_DOCS_PATH = '/docs/pattern-library/';
