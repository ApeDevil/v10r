---
title: "Retrieval ingest/search endpoints"
description: "The RAG corpus is fed and queried through /api/retrieval/* HTTP endpoints plus a unified ingest door: the app runtime and the Bun docs-ingest script share the…"
category: "AI"
---

# Retrieval ingest/search endpoints

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

**Kind:** pattern — build it in the target project

**Category:** AI · **Tier:** deep · **Maturity (derived):** demonstrated (health: 1 unverified-showcase) · 1/3 invariants verified, 2 partial · **Risk:** medium — writes to the corpus store; provider quotas apply

The RAG corpus is fed and queried through /api/retrieval/* HTTP endpoints plus a unified ingest door: the app runtime and the Bun docs-ingest script share the same pure planChunks() core.

**When to use:** Use when the corpus must be maintainable from more than one runtime (app UI and scripts) without forking chunking logic.

**Capabilities:** rag ingest · corpus ingest · retrieval api · search endpoint · document ingestion

[Explore its composition, dependencies, evidence and adoption plan](/ontology/retrieval-endpoints)

**Needs:** required llm-provider, relational-db, vector-search · conditional graph-db (when a corpus also has a graph consumer, so ingest mirrors it into a graph store and retirement must clean it there; or when the graph tier answers multi-hop relationship questions)

## Avoid when

- The corpus is fed from one runtime only — a single in-process ingest call needs no HTTP door or shared pure chunker
- Chunking needs I/O such as per-chunk LLM contextual prep — the door is shareable across runtimes only because planChunks() is pure

## Alternatives

- **Ingest in-process from the app alone, with no script or HTTP door** — prefer when documents arrive only through the app UI and are never bulk-loaded by a script

## Docs

- [docs/blueprint/ai/knowledge-base.md](/docs/blueprint/ai/knowledge-base) — The ingest door pattern ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/ai/knowledge-base.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/ai/knowledge-base.md))

## Code

- `src/routes/api/retrieval/ingest/+server.ts` — Ingest endpoint (namespace is /api/retrieval/*, not /api/rag/*) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/routes/api/retrieval/ingest/+server.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/routes/api/retrieval/ingest/+server.ts))
- `src/routes/api/retrieval/search/+server.ts` — Search endpoint ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/routes/api/retrieval/search/+server.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/routes/api/retrieval/search/+server.ts))
- `src/lib/server/retrieval/ingest/index.ts` — Runtime ingest module ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/retrieval/ingest/index.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/retrieval/ingest/index.ts))
- `scripts/db/ingest-docs.ts` — Bun script sharing the same planChunks() door ([GitHub](https://github.com/ApeDevil/v10r/blob/main/scripts/db/ingest-docs.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/scripts/db/ingest-docs.ts))
- `src/lib/server/db/retrieval/docs-corpus.ts` — The docs script’s store: one transaction per document, database passed in ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/db/retrieval/docs-corpus.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/db/retrieval/docs-corpus.ts))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/server/retrieval/embed.test.ts` — supports claims only (passed, current; covers no invariant) · claims: generateEmbedding calls the SDK with maxRetries 0, retries a 429 once within a two-attempt budget, fails fast on a non-quota error, and counts one usage increment per successful call. generateEmbedding refuses without an embed call when the Google connection has no key or a supplied connection is unavailable, and uses a supplied connection without reading the provider row. generateEmbeddings returns batch embeddings with one counted call and short-circuits an empty input without calling the SDK. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/retrieval/embed.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/retrieval/embed.test.ts))
- db-test `src/lib/server/retrieval/tiers/section-parents.pglite.test.ts` (1 selected test group) — verifies (passed, current) · covers section-parents-unembedded · claims: Tier 1 never returns an unembedded section, tier 2 does ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/retrieval/tiers/section-parents.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/retrieval/tiers/section-parents.pglite.test.ts))
- db-test `src/lib/server/db/retrieval/docs-corpus.pglite.test.ts` (1 selected test group) — partially verifies (passed, current) · covers keyed-reingest-idempotent (partly) · claims: A docs document, its key, its chunks and the retirement of the prior copy commit together ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/db/retrieval/docs-corpus.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/db/retrieval/docs-corpus.pglite.test.ts))
- db-test `src/lib/server/retrieval/ingest/ingest-retirement.pglite.test.ts` (2 selected test groups) — partially verifies (passed, current) · covers keyed-reingest-idempotent (partly), section-parents-unembedded (partly) · claims: A matching key skips the ingest ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/retrieval/ingest/ingest-retirement.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/retrieval/ingest/ingest-retirement.pglite.test.ts))
- unit-test `src/routes/api/retrieval/search/server.test.ts` (1 selected test group) — supports claims only (passed, current; covers no invariant) · claims: The endpoint searches as the signed-in user whatever the body names, and bounds its input ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/routes/api/retrieval/search/server.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/routes/api/retrieval/search/server.test.ts))
- unit-test `src/lib/server/retrieval/plan.test.ts` (2 selected test groups) — partially verifies (passed, current) · covers one-ingest-door (partly) · claims: The chunker both runtimes import has no app dependency ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/retrieval/plan.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/retrieval/plan.test.ts))

## Proof

- [`/showcases/ai/chatbot`](/showcases/ai/chatbot) — Retrieval now lives as the #retrieval section of the surface pages; the ingest/explorer showcases were retired

## Invariants

- `one-ingest-door` [partially verified] One ingest door: the standalone script reuses the app's pure planChunks() so both runtimes share one chunking implementation.
- `section-parents-unembedded` [verified] Section-parent chunks are stored with embedding = NULL so tier-1 retrieval never surfaces them.
- `keyed-reingest-idempotent` [partially verified] Re-ingest by the docs script and the desk sync is resume-safe: a source whose derivation key matches is skipped and a changed one replaces its copy; POST /api/retrieval/ingest always creates a new document.

## Emulation notes

- Keep the chunker pure (no I/O) — that is what makes the door shareable across runtimes.
- Mind embedding-provider daily quotas when re-ingesting a whole corpus.
- Embed first, then replace the copy in one transaction. A document keeps at most 50 chunks here; the rest is dropped without a word.

## Relationships

**Builds on (must be available; the target’s own equivalent satisfies it)**

- [Grounded retrieval with a corpus map](/docs/pattern-library/layered-rag) — The endpoints feed and query the retrieval kernel over HTTP; the kernel is the foundation they expose.

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.


---

_Machine-readable record: `retrieval-endpoints` in `pattern-library/registry.json`._
