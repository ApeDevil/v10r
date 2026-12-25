---
title: "Screen read model"
description: "Frequently-read views are served from a purpose-built projection instead of rebuilding the same joins per request — analytics rollups and the per-locale…"
category: "Data Velocity"
---

# Screen read model

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** Data Velocity · **Tier:** light · **Maturity (derived):** implemented · **Risk:** medium — a projection that outlives its rebuild path becomes a second source of truth

Frequently-read views are served from a purpose-built projection instead of rebuilding the same joins per request — analytics rollups and the per-locale prerendered search shards.

**When to use:** Use when one screen repeatedly needs several tables, counts, permissions and aggregates at once. Not for a screen a direct query already answers.

**Capabilities:** read model · projection · denormalization · dashboard performance

[Explore its composition, dependencies, evidence and adoption plan](/ontology/screen-read-model)

**Needs:** required relational-db

## Avoid when

- The reader must see its own latest write, or nothing can rebuild the projection from its source

## Alternatives

- **A database materialized view refreshed on a schedule** — prefer when the projection is one SQL query over one database and a full refresh is cheap

## Docs

- [docs/blueprint/velocity/data.md#screen-read-model](/docs/blueprint/velocity/data) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/velocity/data.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/velocity/data.md))

## Code

- `src/lib/server/db/analytics/` — Rollups the dashboards read instead of scanning events ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/server/db/analytics) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/server/db/analytics))
- `src/routes/api/search-index/[locale]/+server.ts` — The per-locale prerendered search shard ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/routes/api/search-index/[locale]/+server.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/routes/api/search-index/[locale]/+server.ts))
- `src/lib/server/perf/screen-read-growth.pglite.test.ts` — Counts the rows each screen reads at two table sizes ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/perf/screen-read-growth.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/perf/screen-read-growth.pglite.test.ts))

## Relationships

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.


---

_Machine-readable record: `screen-read-model` in `pattern-library/registry.json`._
