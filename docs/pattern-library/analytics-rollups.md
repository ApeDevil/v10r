---
title: "Rollup & cleanup jobs"
description: "Two scheduled jobs aggregate yesterday's events into a daily_page_stats table and enforce each table's own retention window from the shared schedule across…"
category: "Analytics"
---

# Rollup & cleanup jobs

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** Analytics · **Tier:** light · **Maturity (derived):** demonstrated · **Risk:** low — background job scoped to analytics tables, idempotent

Two scheduled jobs aggregate yesterday's events into a daily_page_stats table and enforce each table's own retention window from the shared schedule across the analytics tables.

**When to use:** Use this pair as the pattern for turning raw event tables into a trend-friendly daily rollup while keeping storage bounded.

**Capabilities:** scheduled rollup · analytics retention windows

[Explore its composition, dependencies, evidence and adoption plan](/ontology/analytics-rollups)

**Needs:** required relational-db, scheduler

## Docs

- [docs/blueprint/architecture/jobs.md](/docs/blueprint/architecture/jobs) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/architecture/jobs.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/architecture/jobs.md))

## Code

- `src/lib/server/jobs/analytics-rollup.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/jobs/analytics-rollup.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/jobs/analytics-rollup.ts))
- `src/lib/server/jobs/analytics-cleanup.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/jobs/analytics-cleanup.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/jobs/analytics-cleanup.ts))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- db-test `src/lib/server/jobs/analytics-rollup.pglite.test.ts` — supports claims only (passed, current; covers no invariant) · claims: analyticsRollup aggregates yesterday's events into one daily_page_stats row per path with pageviews, unique visitors and average engagement duration, and returns the upserted row count. Re-running the rollup upserts the same rows instead of duplicating them. Bounce rate counts only single-page sessions with no engagement event. Traffic from sessions never human-confirmed is counted only in unconfirmedPageviews, so a crawler-only path gets a row with zeroed headline columns. Events tagged with a debug owner are excluded from the rollup. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/jobs/analytics-rollup.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/jobs/analytics-rollup.pglite.test.ts))
- db-test `src/lib/server/retention/analytics-windows.pglite.test.ts` (1 selected test group) — supports claims only (passed, current; covers no invariant) · claims: The cleanup keeps the row on each window's edge, deletes the one past it, and changes nothing on a second run. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/retention/analytics-windows.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/retention/analytics-windows.pglite.test.ts))
- db-test `src/lib/server/jobs/analytics-rollup.pglite.test.ts` (3 selected test groups) — supports claims only (passed, current; covers no invariant) · claims: Average engaged time weighs each session once per page. The rolled-up day is a UTC day whatever the database time zone, and a re-run picks up late events. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/jobs/analytics-rollup.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/jobs/analytics-rollup.pglite.test.ts))

## Relationships

**Builds on (must be available; the target’s own equivalent satisfies it)**

- [Jobs and scheduling](/docs/pattern-library/job-scheduling) — Rollups and retention windows run as registered jobs.

**References (context only, never a step)**

- [Data retention policy & purge jobs](/docs/pattern-library/data-retention) — The general retention policy; this record applies only the analytics tables' windows from its schedule, beside the daily rollup.

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.

**Referenced by**

- [Data Meaning Efficiency](/docs/pattern-library/data-meaning-efficiency)


---

_Machine-readable record: `analytics-rollups` in `pattern-library/registry.json`._
