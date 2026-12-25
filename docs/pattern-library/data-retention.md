---
title: "Data retention policy & purge jobs"
description: "One schedule states how long each kind of record is kept; the jobs that delete, the privacy page and the gates all read it. A coverage gate fails when a table…"
category: "Admin & Privacy"
---

# Data retention policy & purge jobs

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** Admin & Privacy · **Tier:** light · **Maturity (derived):** demonstrated (health: 1 unverified-showcase) · **Risk:** medium — retention gaps or over-eager purges both carry compliance/data-loss risk

One schedule states how long each kind of record is kept; the jobs that delete, the privacy page and the gates all read it. A coverage gate fails when a table neither ages out, nor ends with a parent row, nor has a declared ending, so a new table cannot grow forever unnoticed.

**When to use:** Use when a new data domain needs an automatic expiry/purge cycle rather than indefinite retention.

**Capabilities:** scheduled purge · retention policy · retention schedule

[Explore its composition, dependencies, evidence and adoption plan](/ontology/data-retention)

**Needs:** required relational-db, scheduler · conditional object-storage (when retained data includes stored files)

## Avoid when

- A table holds millions of expired rows — each run here is one DELETE; delete in batches by primary key, with an index on the age column, so locks stay short

## Docs

- [docs/blueprint/architecture/jobs.md](/docs/blueprint/architecture/jobs) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/architecture/jobs.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/architecture/jobs.md))

## Code

- `src/lib/server/jobs/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/server/jobs) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/server/jobs))
- `src/lib/server/retention/` — The schedule the jobs, the privacy page and the gates read ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/server/retention) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/server/retention))
- `src/lib/server/retention/schedule.ts` — How long each kind is kept ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/retention/schedule.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/retention/schedule.ts))
- `src/lib/server/retention/coverage.ts` — The declared ending of each table; a cascade counts only where every row has the parent ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/retention/coverage.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/retention/coverage.ts))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/server/retention/schedule.gate.test.ts` (1 selected test group) — supports claims only (passed, current; covers no invariant) · claims: Every window lives in one schedule, names a job that exists and reads it; a hard-coded window fails. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/retention/schedule.gate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/retention/schedule.gate.test.ts))
- unit-test `src/lib/server/retention/coverage.gate.test.ts` (1 selected test group) — supports claims only (passed, current; covers no invariant) · claims: Every table is scheduled, bound to a parent by cascade, or has a declared ending. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/retention/coverage.gate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/retention/coverage.gate.test.ts))
- db-test `src/lib/server/retention/analytics-windows.pglite.test.ts` (2 selected test groups) — supports claims only (passed, current; covers no invariant) · claims: A window is whole UTC days, also across a clock change in the server's time zone. A row on the edge stays, a row past it goes, and a second run changes nothing. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/retention/analytics-windows.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/retention/analytics-windows.pglite.test.ts))
- db-test `src/lib/server/jobs/retention.pglite.test.ts` (3 selected test groups) — supports claims only (passed, current; covers no invariant) · claims: Desk and retrieval sweeps delete only expired trash, never a live file or document. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/jobs/retention.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/jobs/retention.pglite.test.ts))

## Proof

- [`/showcases/privacy/retention`](/showcases/privacy/retention)

## Relationships

**Builds on (must be available; the target’s own equivalent satisfies it)**

- [Jobs and scheduling](/docs/pattern-library/job-scheduling) — Purges run as registered jobs on a fixed cadence.

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.

**Referenced by**

- [Rollup & cleanup jobs](/docs/pattern-library/analytics-rollups)
- [Data Meaning Efficiency](/docs/pattern-library/data-meaning-efficiency)
- [Cost-Efficient Design](/docs/pattern-library/cost-efficient-design)
- [Resource-consumption contract](/docs/pattern-library/resource-consumption-contract)


---

_Machine-readable record: `data-retention` in `pattern-library/registry.json`._
