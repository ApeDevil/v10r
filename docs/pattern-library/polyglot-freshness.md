---
title: "Polyglot freshness"
description: "Keeps references between Postgres and Neo4j valid without cross-store foreign keys: retire the Postgres row first, record a graph-cleanup obligation, close it…"
category: "Databases & Storage"
---

# Polyglot freshness

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** Databases & Storage · **Tier:** light · **Maturity (derived):** demonstrated · **Risk:** medium — spans two external managed services (Postgres, Neo4j)

Keeps references between Postgres and Neo4j valid without cross-store foreign keys: retire the Postgres row first, record a graph-cleanup obligation, close it only after an empty read-back, and reconcile the rest.

**When to use:** Apply when a delete or update in one store, such as a Postgres user or item, must propagate to or invalidate related Neo4j nodes.

**Capabilities:** cross-store consistency

[Explore its composition, dependencies, evidence and adoption plan](/ontology/polyglot-freshness)

**Needs:** required graph-db, relational-db

## Avoid when

- One store can hold both shapes — a recursive query in Postgres needs no reconciliation at all

## Docs

- [docs/blueprint/db/polyglot-freshness.md](/docs/blueprint/db/polyglot-freshness) — An illustrative design; its outbox gives up after three tries, the code never does ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/db/polyglot-freshness.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/db/polyglot-freshness.md))

## Code

- `src/lib/server/retrieval/graph-reconciliation.ts` — Fail-closed Postgres/Neo4j inventory and reconciliation plan ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/retrieval/graph-reconciliation.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/retrieval/graph-reconciliation.ts))
- `src/lib/server/retrieval/retirement.ts` — Tombstone plus a fenced cleanup obligation that a late write reopens ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/retrieval/retirement.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/retrieval/retirement.ts))
- `src/lib/server/db/retrieval/mutations.ts` — Closes a debt only for the generation seen before the work ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/db/retrieval/mutations.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/db/retrieval/mutations.ts))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- db-test `src/lib/server/retrieval/retirement.pglite.test.ts` — supports claims only (passed, current; covers no invariant) · claims: Against PGlite with a fake graph: content leaves retrieval even when Neo4j is down, the cleanup obligation stays open until an empty read-back, and a graph write that lands after retirement reopens it. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/retrieval/retirement.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/retrieval/retirement.pglite.test.ts))
- unit-test `src/lib/server/retrieval/graph-reconciliation.test.ts` — supports claims only (passed, current; covers no invariant) · claims: The plan removes only what no live document of the same owner supports, reports unfinished and other-owner footprints instead of deleting them, binds its digest to its scope, and fails closed on malformed inventories. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/retrieval/graph-reconciliation.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/retrieval/graph-reconciliation.test.ts))

## Relationships

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.


---

_Machine-readable record: `polyglot-freshness` in `pattern-library/registry.json`._
