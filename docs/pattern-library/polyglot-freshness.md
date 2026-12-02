---
title: "Polyglot freshness"
description: "Documents strategies for keeping references between Postgres and Neo4j valid, since no foreign keys exist across the two stores."
category: "Databases & Storage"
---

# Polyglot freshness

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** Databases & Storage · **Tier:** light · **Maturity (derived):** implemented · **Risk:** medium — spans two external managed services (Postgres, Neo4j)

Documents strategies for keeping references between Postgres and Neo4j valid, since no foreign keys exist across the two stores.

**When to use:** Apply when a delete or update in one store, such as a Postgres user or item, must propagate to or invalidate related Neo4j nodes.

**Capabilities:** cross-store consistency

[Explore its composition, dependencies, evidence and adoption plan](/docs/pattern-library/explorer?id=polyglot-freshness)

**Needs:** required graph-db, relational-db

## Docs

- [docs/blueprint/db/polyglot-freshness.md](/docs/blueprint/db/polyglot-freshness) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/db/polyglot-freshness.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/db/polyglot-freshness.md))

## Code

- `src/lib/server/retrieval/graph-reconciliation.ts` — Fail-closed Postgres/Neo4j inventory and reconciliation plan ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/retrieval/graph-reconciliation.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/retrieval/graph-reconciliation.ts))

## Relationships

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.


---

_Machine-readable record: `polyglot-freshness` in `pattern-library/registry.json`._
