---
title: "Temporal data modeling"
description: "A four-rung ladder — last write, transaction time (revision rows), valid time (periods, non-overlap by exclusion constraint), bitemporal — climbed only as far…"
category: "Databases & Storage"
---

# Temporal data modeling

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** Databases & Storage · **Tier:** light · **Maturity (derived):** demonstrated (health: 1 unverified-showcase) · **Risk:** low — documentation over existing tables

A four-rung ladder — last write, transaction time (revision rows), valid time (periods, non-overlap by exclusion constraint), bitemporal — climbed only as far as a question someone actually asks; bitemporal only for auditable retroactive corrections.

**When to use:** Use when deciding whether a table needs history, an effective period, or both.

**Capabilities:** valid time · transaction time · bitemporal · as-of query · range non-overlap

[Explore its composition, dependencies, evidence and adoption plan](/ontology/temporal-data-modeling)

**Needs:** required relational-db · v10r's implementation uses vector-search

## Avoid when

- Nobody asks what was true at a past date — updated_at plus a revision table answers every edit-history question
- You need the bitemporal rung ready to copy — v10r names it and shows the rungs below it, but has no table that keeps superseded beliefs; a correction there closes the old row's recorded period and inserts new rows, in one transaction

## Alternatives

- **WITHOUT OVERLAPS keys and PERIOD foreign keys** — prefer when PostgreSQL 18 or later is guaranteed and the schema is written in SQL

## Docs

- [docs/blueprint/db/relational.md#how-much-time-to-model](/docs/blueprint/db/relational) — The ladder, the PG18 status, the bound convention ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/db/relational.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/db/relational.md))

## Code

- `src/lib/server/db/showcase/temporal.pglite.test.ts` — Start here: periods, the overlap rule and the as-of query, run ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/db/showcase/temporal.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/db/showcase/temporal.pglite.test.ts))
- `src/lib/server/db/schema/showcase/temporal-record.ts` — Valid time + recorded_at; has neither an entity nor the overlap rule ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/db/schema/showcase/temporal-record.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/db/schema/showcase/temporal-record.ts))
- `src/lib/server/db/showcase/queries.ts` — queryTemporalAt — the as-of query ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/db/showcase/queries.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/db/showcase/queries.ts))
- `src/lib/server/db/schema/blog/revision.ts` — Transaction time: immutable revisions ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/db/schema/blog/revision.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/db/schema/blog/revision.ts))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- db-test `src/lib/server/db/showcase/temporal.pglite.test.ts` — supports claims only (passed, current; covers no invariant) · claims: Two adjacent half-open periods give their shared instant to the later one only, as-of reads compare instants rather than wall clocks, and a period that ends at or before its start is refused. The exclusion constraint the doc describes, applied to PGlite with btree_gist, refuses overlapping periods of one entity and accepts adjacent ones and other entities. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/db/showcase/temporal.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/db/showcase/temporal.pglite.test.ts))

## Proof

- [`/showcases/db/relational/mutability`](/showcases/db/relational/mutability) — #temporal — query what was valid on a date

## Relationships

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.


---

_Machine-readable record: `temporal-data-modeling` in `pattern-library/registry.json`._
