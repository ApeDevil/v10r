---
title: "Grounded retrieval with a corpus map"
description: "One shared retrieve() kernel (embed → tiers → RRF fusion) under a single user_id tenant filter, composed per turn by the chatbot profile: a deterministic…"
category: "AI"
---

# Grounded retrieval with a corpus map

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

**Kind:** pattern — build it in the target project

**Category:** AI · **Tier:** deep · **Maturity (derived):** demonstrated (health: 1 unverified-showcase) · 1/4 invariants verified, 3 partial · **Risk:** medium — external embedding/LLM providers with quota limits

One shared retrieve() kernel (embed → tiers → RRF fusion) under a single user_id tenant filter, composed per turn by the chatbot profile: a deterministic corpus map anchors every turn, a relevance-gated docs lane and the catalog lane ground the prompt, and a post-stream verifier ties each path the answer names to what the turn surfaced.

**When to use:** Use when a project needs grounded answers over a corpus: start with read-only search plus citation/provenance before adding any mutating tools.

**Capabilities:** rag · retrieval · grounded answers · citations · knowledge base · embeddings search · corpus map

[Explore its composition, dependencies, evidence and adoption plan](/ontology/layered-rag)

**Needs:** required llm-provider, relational-db, vector-search · conditional graph-db (when the graph tier answers multi-hop relationship questions)

## Avoid when

- The corpus fits in the prompt whole — an ingest-built map plus full text needs no embeddings, quota or chunk-level tenant filter
- Questions are where-is lookups by title or path — the catalog's keyword and Postgres FTS lanes answer them without an embedding
- Answers must reflect live per-request rows — chunks are ingest-time copies, refreshed off the hot path by a polling job

## Alternatives

- **Keyword search over Postgres FTS (the search_catalog lanes), no vectors** — prefer when queries name titles or paths and no embedding provider or quota is available
- **A RAG framework (LangChain, LlamaIndex) instead of a hand-rolled kernel** — prefer when the project is Python-first, where the framework ecosystem is mature, and inspectable seams matter less than ready-made loaders

## Docs

- [docs/blueprint/ai/layered-rag.md](/docs/blueprint/ai/layered-rag) — Kernel, profiles, corpus map, catalog grounding, docs corpus ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/ai/layered-rag.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/ai/layered-rag.md))
- [docs/blueprint/ai/knowledge-base.md](/docs/blueprint/ai/knowledge-base) — Corpus and ingest door ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/ai/knowledge-base.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/ai/knowledge-base.md))
- [docs/blueprint/ai/graph-rag.md](/docs/blueprint/ai/graph-rag) — Graph tier ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/ai/graph-rag.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/ai/graph-rag.md))

## Code

- `src/lib/server/retrieval/index.ts` — retrieve() — the single shared kernel ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/retrieval/index.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/retrieval/index.ts))
- `src/lib/server/retrieval/plan.ts` — Retrieval planning ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/retrieval/plan.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/retrieval/plan.ts))
- `src/lib/server/retrieval/tiers/` — Tier implementations ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/server/retrieval/tiers) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/server/retrieval/tiers))
- `src/lib/server/ai/capabilities/project-map.ts` — The corpus map as the prompt anchor ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/capabilities/project-map.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/capabilities/project-map.ts))
- `src/lib/server/ai/capabilities/project-docs.ts` — Relevance-gated docs lane + search_project_docs ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/capabilities/project-docs.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/capabilities/project-docs.ts))
- `src/lib/server/db/schema/retrieval/corpus-map.ts` — retrieval.corpus_map — built at ingest, never by a model ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/db/schema/retrieval/corpus-map.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/db/schema/retrieval/corpus-map.ts))
- `src/lib/server/retrieval/markdown-split.ts` — The splitter ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/retrieval/markdown-split.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/retrieval/markdown-split.ts))
- `src/lib/server/ai/catalog-citations.ts` — The verifier: each path an answer names against the catalog ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/catalog-citations.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/catalog-citations.ts))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/server/retrieval/index.test.ts` (1 selected test group) — partially verifies (passed, current) · covers single-tenant-filter (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/retrieval/index.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/retrieval/index.test.ts))
- unit-test `src/lib/server/retrieval/index.test.ts` (5 selected test groups) — supports claims only (passed, current; covers no invariant) · claims: retrieve reuses a supplied embedding, looks up graph entities only when the graph tier contributed, survives a failed tier, and emits step events; formatContextForPrompt numbers chunks with titles. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/retrieval/index.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/retrieval/index.test.ts))
- unit-test `src/lib/server/retrieval/plan.test.ts` — supports claims only (passed, current; covers no invariant) · claims: planChunks yields parents with nested children, sequential positions, unique chk_ ids and SHA-256 hashes, and its output matches the fingerprint pinned for CHUNKER_VERSION. The planner modules import no #lib or $app module and use no import.meta (static scan). ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/retrieval/plan.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/retrieval/plan.test.ts))
- unit-test `src/lib/server/retrieval/rank.test.ts` — supports claims only (passed, current; covers no invariant) · claims: Reciprocal rank fusion boosts chunks found in several lists, sorts descending, keeps metadata deterministically and does not mutate inputs; deduplicateAndCap removes duplicate chunk ids and caps. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/retrieval/rank.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/retrieval/rank.test.ts))
- unit-test `src/lib/server/ai/capabilities/project-map.test.ts` — partially verifies (passed, current) · covers corpus-map-from-ingest (partly) · claims: loadProjectMap returns null without a map, the body whole under budget, and a cut with an ellipsis and truncatedAt over budget. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/capabilities/project-map.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/capabilities/project-map.test.ts))
- unit-test `src/lib/server/ai/profile/chatbot.test.ts` (3 selected test groups) — partially verifies (passed, current) · covers included-not-cited (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/profile/chatbot.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/profile/chatbot.test.ts))
- unit-test `src/lib/server/ai/profile/chatbot.test.ts` (3 selected test groups) — supports claims only (passed, current; covers no invariant) · claims: The chatbot embeds the user message once per turn (nothing on a trivial turn), shares the vector with the docs lane and reuses the request connection. Lane timings are recorded without query text, and the docs retrieval is handed to search_project_docs as its seed, empty results included. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/profile/chatbot.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/profile/chatbot.test.ts))
- db-test `src/lib/server/retrieval/tiers/graph.pglite.test.ts` (1 selected test group) — partially verifies (passed, current) · covers single-tenant-filter (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/retrieval/tiers/graph.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/retrieval/tiers/graph.pglite.test.ts))
- unit-test `src/lib/server/multi-client-core.test.ts` (1 selected test group) — verifies (passed, current) · covers tools-bind-user (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/multi-client-core.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/multi-client-core.test.ts))
- db-test `src/lib/server/retrieval/tiers/contextual.pglite.test.ts` (1 selected test group) — partially verifies (passed, current) · covers single-tenant-filter (partly) · claims: Tier 1 returns only the asking owner’s chunks ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/retrieval/tiers/contextual.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/retrieval/tiers/contextual.pglite.test.ts))
- db-test `src/lib/server/retrieval/tiers/source-scope.pglite.test.ts` (1 selected test group) — partially verifies (passed, current) · covers single-tenant-filter (partly) · claims: The corpus boundary holds in the tier 1 and 2 SQL ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/retrieval/tiers/source-scope.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/retrieval/tiers/source-scope.pglite.test.ts))
- unit-test `src/lib/server/ai/profile/profile.test.ts` (1 selected test group) — verifies (passed, current) · covers tools-bind-user (partly) · claims: The model cannot name whose data a tool reads ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/profile/profile.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/profile/profile.test.ts))

## Proof

- [`/showcases/ai/chatbot`](/showcases/ai/chatbot)

## Invariants

- `single-tenant-filter` [partially verified] The kernel is never forked: every lane of the one kernel carries the user_id condition at the chunk level, and that is the corpus boundary.
- `tools-bind-user` [verified] Retrieval tools close over the turn's userId when their capability mounts them — the model cannot forge identity.
- `corpus-map-from-ingest` [partially verified] The corpus map is built from the documents at ingest, never compiled by a model: the prompt anchor cannot drift from the corpus it describes.
- `included-not-cited` [partially verified] Inclusion never claims influence — a chunk in the prompt is `included`; only a path the answer names against a surfaced row is `cited`.

## Emulation notes

- 'nRAG' in docs is a concept name only — the code identifier is retrieval/retrieve(); do not search for an nRAG module.
- Build the chunk layer and the ingest-built map first; an LLM-compiled summary layer was tried here and retired — it had no writer and every fresh user started empty.
- Vector search nearly always returns something, and fused rank scores say nothing about relevance. To say that nothing fits, set a distance limit measured on your own questions; v10r relies on the model and the verifier here.
- The verifier checks the paths an answer names, not its sentences: a claim without a citation passes.
- Search fails when the embedding fails, although the word lane could answer; that lane needs every word of the question in one chunk. With HNSW an owner of few rows needs `hnsw.iterative_scan`.

## Relationships

**Composes (constituents of its solution)**

- [Graph RAG pipeline](/docs/pattern-library/graph-rag) — optional when multi-hop relationship questions matter: The graph tier adds explainable multi-hop answers beside the vector tiers; the vector tiers answer without it.

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.

**Built on by**

- [Retrieval ingest/search endpoints](/docs/pattern-library/retrieval-endpoints)


---

_Machine-readable record: `layered-rag` in `pattern-library/registry.json`._
