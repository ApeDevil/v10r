---
title: "Graph RAG pipeline"
description: "Vector-similarity chunk retrieval is combined with Neo4j knowledge-graph traversal across three parallel tiers, fused by reciprocal rank fusion, for more…"
category: "AI"
---

# Graph RAG pipeline

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** AI · **Tier:** light · **Maturity (derived):** implemented (health: 1 unverified-showcase) · **Risk:** medium — external LLM providers with quota limits

Vector-similarity chunk retrieval is combined with Neo4j knowledge-graph traversal across three parallel tiers, fused by reciprocal rank fusion, for more explainable answers.

**When to use:** Use when vector search alone misses multi-hop relationship queries that a knowledge graph can answer.

**Capabilities:** graph rag · tiered retrieval

[Explore its composition, dependencies, evidence and adoption plan](/ontology/graph-rag)

**Needs:** required graph-db, llm-provider, relational-db, vector-search

## Avoid when

- Questions are single-hop factual lookups — vector plus keyword retrieval answers them at least as well without a second store
- No one can pay the model extraction per section that builds the graph, or keep a second store in step with retirement and erasure

## Alternatives

- **Entity and relation tables in Postgres walked by a recursive query** — prefer when traversal is one or two hops and the relational database already holds the chunks
- **Vector plus full-text retrieval without a graph tier** — prefer when answers do not need facts joined across documents

## Docs

- [docs/blueprint/ai/graph-rag.md](/docs/blueprint/ai/graph-rag) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/ai/graph-rag.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/ai/graph-rag.md))

## Code

- `src/lib/server/retrieval/tiers/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/server/retrieval/tiers) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/server/retrieval/tiers))
- `src/lib/server/graph/retrieval/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/server/graph/retrieval) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/server/graph/retrieval))

## Proof

- [`/showcases/ai/chatbot`](/showcases/ai/chatbot)

## Relationships

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.

**Part of**

- [Grounded retrieval with a corpus map](/docs/pattern-library/layered-rag) (optional)


---

_Machine-readable record: `graph-rag` in `pattern-library/registry.json`._
