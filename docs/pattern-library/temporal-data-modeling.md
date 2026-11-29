---
title: "Temporal data modeling"
description: "A four-rung ladder — last write, transaction time (revision rows), valid time (periods, non-overlap by exclusion constraint), bitemporal — climbed only as far…"
category: "Databases & Storage"
---

# Temporal data modeling

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** Databases & Storage · **Tier:** light · **Maturity (derived):** implemented (health: 1 unverified-showcase) · **Risk:** low — documentation over existing tables

A four-rung ladder — last write, transaction time (revision rows), valid time (periods, non-overlap by exclusion constraint), bitemporal — climbed only as far as a question someone actually asks; bitemporal only for auditable retroactive corrections.

**When to use:** Use when deciding whether a table needs history, an effective period, or both.

**Capabilities:** valid time · transaction time · bitemporal · as-of query · range non-overlap

[Explore its composition, dependencies, evidence and adoption plan](/docs/pattern-library/explorer?id=temporal-data-modeling)

**Needs:** required relational-db · v10r's implementation uses vector-search

## Avoid when

- Nobody asks what was true at a past date — updated_at plus a revision table answers every edit-history question

## Docs

- [docs/blueprint/db/relational.md#how-much-time-to-model](/docs/blueprint/db/relational) — The ladder, the PG18 status, the bound convention ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/db/relational.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/db/relational.md))

## Code

- `src/lib/server/db/schema/showcase/temporal-record.ts` — Valid time + recorded_at ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/db/schema/showcase/temporal-record.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/db/schema/showcase/temporal-record.ts))
- `src/lib/server/db/showcase/mutations.ts` — queryTemporalAt — the as-of query ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/db/showcase/mutations.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/db/showcase/mutations.ts))
- `src/lib/server/db/schema/blog/revision.ts` — Transaction time: immutable revisions ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/db/schema/blog/revision.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/db/schema/blog/revision.ts))

## Proof

- [`/showcases/db/relational/mutability`](/showcases/db/relational/mutability) — #temporal — query what was valid on a date

## Relationships

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.


---

_Machine-readable record: `temporal-data-modeling` in `pattern-library/registry.json`._
