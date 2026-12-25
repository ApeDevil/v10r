---
title: "Derivation key"
description: "A derived output stores derivationKey(transform@version, inputs) beside itself and is current exactly while a recomputed key matches — catching the code…"
category: "Derivation & Provenance"
---

# Derivation key

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

**Kind:** pattern — build it in the target project

**Category:** Derivation & Provenance · **Tier:** deep · **Maturity (derived):** demonstrated · 0/5 invariants verified, 4 partial · **Risk:** medium — an undeclared input silently serves stale output; the fingerprint test is the guard

A derived output stores derivationKey(transform@version, inputs) beside itself and is current exactly while a recomputed key matches — catching the code changes a content hash cannot see, and skipping re-derivation when nothing moved.

**When to use:** Use for any stored output derived from inputs through code that evolves: chunks and embeddings, rendered projections, extracted metadata, anything expensive to recompute or read while stale.

**Capabilities:** incremental recomputation · stale output detection · skip unchanged · input fingerprint · transform versioning · resumable bulk re-derive

[Explore its composition, dependencies, evidence and adoption plan](/ontology/derivation-key)

**Needs:** conditional relational-db (when derived outputs live in a database (the key is stored beside them)) · v10r's implementation uses graph-db, llm-provider

## Avoid when

- A full rebuild is cheap and nothing reads a stale output in between — regenerate from scratch instead
- An input cannot be named or hashed (wall-clock, network state) — fix the transform to be input-closed before keying it

## Alternatives

- **Content hash of the source only** — prefer when the transform never changes, or a stale output is harmless until the next content edit
- **Hash the transform's source code instead of a version constant** — prefer when recomputation is cheap enough that comment edits re-deriving everything costs nothing

## Docs

- [docs/blueprint/integrity/derivation.md#derivation-key](/docs/blueprint/integrity/derivation) — Transform + inputs, where it runs, and the fingerprint test that keeps the version honest ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/integrity/derivation.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/integrity/derivation.md))

## Code

- `src/lib/server/db/content-hash.ts` — derivationKey() beside contentHash() — the one hash ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/db/content-hash.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/db/content-hash.ts))
- `src/lib/server/retrieval/plan.ts` — CHUNKER_VERSION + chunkingInput(): the chunker's half of every corpus key ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/retrieval/plan.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/retrieval/plan.ts))
- `scripts/db/ingest-docs.ts` — Docs corpus: skip per file on key match; no --force flag ([GitHub](https://github.com/ApeDevil/v10r/blob/main/scripts/db/ingest-docs.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/scripts/db/ingest-docs.ts))
- `src/lib/server/retrieval/ingest/index.ts` — planIngest/ingestIfChanged: content, title, chunker, embedding model and context model as inputs ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/retrieval/ingest/index.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/retrieval/ingest/index.ts))
- `src/lib/server/ai/deskbot-retrieval.ts` — Desk sync keeps unchanged embeddings and re-stamps the copy current ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/deskbot-retrieval.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/deskbot-retrieval.ts))
- `src/lib/desk/formula.ts` — The graph case: per-pass memoised resolver, cycles reported as #CIRC! ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/desk/formula.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/desk/formula.ts))
- `src/lib/utils/canonical-json.ts` — One text for equal settings, whatever their key order ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/utils/canonical-json.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/utils/canonical-json.ts))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/server/db/content-hash.test.ts` (1 selected test group) — partially verifies (passed, current) · covers inputs-declared (partly) · claims: derivationKey is stable for identical transform and inputs, changes when only the transform version changes, when any input changes or reorders, keeps input boundaries distinct, and differs from the content hash of the input. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/db/content-hash.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/db/content-hash.test.ts))
- unit-test `src/lib/server/retrieval/plan.test.ts` (1 selected test group) — partially verifies (passed, current) · covers inputs-declared (partly) · claims: The planChunks output for a fixed fixture hashes to the fingerprint pinned beside CHUNKER_VERSION 1. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/retrieval/plan.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/retrieval/plan.test.ts))
- unit-test `src/lib/server/retrieval/plan.test.ts` (2 selected test groups) — supports claims only (passed, current; covers no invariant) · claims: planChunks yields one section parent for short text, nests paragraph children under it, splits long text into sequentially positioned parents with unique chk_ ids and SHA-256 hashes, and respects section targets. plan.ts, markdown-split.ts and embed-config.ts import no #lib or $app module and use no import.meta. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/retrieval/plan.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/retrieval/plan.test.ts))
- unit-test `src/lib/server/ai/deskbot-retrieval.test.ts` — partially verifies (passed, current) · covers success-only-key (partly) · claims: syncDeskFileToRetrieval ingests before deleting the previous copy, passes the stored derivation key to ingestIfChanged, keeps and re-stamps a copy when ingest reports no change, keeps the old copy when ingest throws, and drops the copy of an emptied file. Pin and unpin are deferred off the response; attributeDeskHits names each hit's file, indexedAt and stale flag. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/deskbot-retrieval.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/deskbot-retrieval.test.ts))
- db-test `src/lib/server/db/retrieval/docs-corpus.pglite.test.ts` (1 selected test group) — partially verifies (passed, current) · covers key-with-output (partly), success-only-key (partly) · claims: An interrupted derivation leaves no key behind ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/db/retrieval/docs-corpus.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/db/retrieval/docs-corpus.pglite.test.ts))
- db-test `src/lib/server/retrieval/ingest/ingest-retirement.pglite.test.ts` (1 selected test group) — partially verifies (passed, current) · covers inputs-declared (partly), missing-means-stale (partly) · claims: A change of the ingest’s own output fails beside its version ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/retrieval/ingest/ingest-retirement.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/retrieval/ingest/ingest-retirement.pglite.test.ts))

## Invariants

- `inputs-declared` [partially verified] Every input that changes the output is listed or covered by the transform version — an undeclared input is the one way the key lies.
- `key-with-output` [partially verified] The key sits on the output’s own row and is read as current only once that output committed whole.
- `missing-means-stale` [partially verified] A missing key means stale, never fresh.
- `one-input-builder` [not verified] Each shared input is built by exactly one function, so two producers cannot key the same derivation differently.
- `success-only-key` [partially verified] Only a successfully derived output's key counts — a failed derivation that stored its key must not satisfy the next comparison.

## Emulation notes

- Pin the transform's OUTPUT on a fixture next to its version constant; a behaviour change then fails a test and forces the bump-or-not decision instead of relying on memory.
- Prefer a version constant over hashing the transform's source when re-derivation is expensive (embeddings against a daily quota): a comment edit must not re-embed a corpus.
- Make the bulk re-derive resumable by construction: process per item and write each key with its output, so a run cut short leaves the rest keyed stale and the next run continues.
- When a skip leaves an output untouched, re-stamp its index time if readers compare it with the source's edit time — otherwise the verified-current copy reports itself stale.
- The same key decides reuse in builds and tests: a derivation computed once per run, a test group selected by the inputs it depends on. Count the saving only after showing the outcome equal: the same tests discovered, the same outputs written.
- Turn a settings object into text with sorted keys before it becomes an input: plain JSON.stringify makes a reordered object look changed.
- Compute the key from the inputs you read for this run, not from a second read before the write: a source edited meanwhile must leave the output stale. Two readers that find it stale together both pay unless the work is joined (bounded-work-coalescing).

## Relationships

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.

**Part of**

- [Asset production pipeline](/docs/pattern-library/asset-production-pipeline) (required)
- [Provenance record](/docs/pattern-library/provenance-record) (required)

**Referenced by**

- [Bounded work coalescing](/docs/pattern-library/bounded-work-coalescing)
- [Data Computation Efficiency](/docs/pattern-library/data-computation-efficiency)


---

_Machine-readable record: `derivation-key` in `pattern-library/registry.json`._
