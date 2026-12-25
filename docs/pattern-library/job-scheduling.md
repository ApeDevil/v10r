---
title: "Jobs and scheduling"
description: "A slug → {execute, cadence} job registry with a unified runner. The registry owns what runs and how often it is due (daily | weekly); the platform owns only…"
category: "Jobs & Scheduling"
---

# Jobs and scheduling

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

**Kind:** pattern — build it in the target project

**Category:** Jobs & Scheduling · **Tier:** deep · **Maturity (derived):** demonstrated (health: 2 unverified-showcase) · 0/6 invariants verified, 6 partial · **Risk:** medium — touches deploy config and background execution

A slug → {execute, cadence} job registry with a unified runner. The registry owns what runs and how often it is due (daily | weekly); the platform owns only the clock — one daily /api/cron/due sweep on Vercel, a flat interval on persistent hosts — so switching hosts needs zero job-code change.

**When to use:** Use for any recurring or background work — the registry/runner split keeps jobs testable and host-portable.

**Capabilities:** background jobs · cron · scheduled tasks · job registry · recurring work · cron scheduling · platform-agnostic jobs

[Explore its composition, dependencies, evidence and adoption plan](/ontology/job-scheduling)

**Needs:** required relational-db, scheduler · v10r's implementation uses object-storage

## Avoid when

- The work is a stream of items to claim and retry — that is a queue worker pulling an outbox, not a pushed job
- A non-critical side effect of one request (cache invalidation, analytics) — waitUntil covers it without a registry entry
- Jobs need distinct sub-daily schedules — Vercel Hobby cron fires daily only and the persistent scheduler runs one flat interval

## Alternatives

- **A managed job platform (Inngest, Trigger.dev)** — prefer when the project runs on Node rather than Bun and wants managed retries, step functions and run history more than zero-dependency portability
- **BullMQ over Redis** — prefer when the app runs on a persistent host with a long-lived Redis connection, not serverless
- **waitUntil from @vercel/functions** — prefer when the work is a fire-and-forget side effect of one request whose silent failure is acceptable

## Docs

- [docs/blueprint/architecture/jobs.md](/docs/blueprint/architecture/jobs) — The full pattern including cadence ownership ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/architecture/jobs.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/architecture/jobs.md))
- [docs/blueprint/deployment.md](/docs/blueprint/deployment) — Platform scheduling — Cadence is owned entirely by platform config — vercel.json crons hitting /api/cron/[job] on serverless, or a single flat setInterval scheduler on persistent containers — so the job registry itself never changes when switching hosts. Use when a job must run on a schedule across more than one hosting target without duplicating scheduling logic per platform. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/deployment.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/deployment.md))

## Code

- `src/lib/server/jobs/index.ts` — Registry: slug → execute, cadence, standalone; insertion order is run order ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/jobs/index.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/jobs/index.ts))
- `src/lib/server/jobs/runner.ts` — runJob(): claim, run, log ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/jobs/runner.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/jobs/runner.ts))
- `src/lib/server/jobs/scheduler.ts` — Container-mode persistent setInterval scheduler ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/jobs/scheduler.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/jobs/scheduler.ts))
- `src/routes/api/cron/[job]/+server.ts` — Dynamic Vercel cron entry ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/routes/api/cron/[job]/+server.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/routes/api/cron/[job]/+server.ts))
- `src/routes/api/cron/due/+server.ts` — The daily sweep: runs jobsDueOn(today) sequentially in registry order ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/routes/api/cron/due/+server.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/routes/api/cron/due/+server.ts))
- `vercel.json` — Where cron schedules live ([GitHub](https://github.com/ApeDevil/v10r/blob/main/vercel.json) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/vercel.json))
- `src/routes/api/cron/` — Platform scheduling ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/routes/api/cron) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/routes/api/cron))
- `src/lib/server/jobs/` — Registered jobs — The concrete job implementations — retention sweeps, cleanup, external sync, and delivery — are idempotent slug-keyed functions run by the shared runner and manageable from an admin UI. Use this catalog as the template when adding a new retention, cleanup, sync, or delivery job to the registry. ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/server/jobs) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/server/jobs))
- `src/hooks.server.ts` — Starts the persistent scheduler, only on a host that stays up ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/hooks.server.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/hooks.server.ts))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/server/jobs/index.test.ts` — partially verifies (passed, current) · covers registry-owns-cadence (partly), registry-order-run-order (partly), standalone-reserved (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/jobs/index.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/jobs/index.test.ts))
- db-test `src/lib/server/jobs/retention.pglite.test.ts` (2 selected test groups) — partially verifies (passed, current) · covers idempotent-jobs (partly) · claims: aiTelemetryRetention nulls turn bodies past the redact window, deletes past the row window and leaves conversation and message rows. mcpTelemetryRetention nulls caller text and trace ids at the short window while keeping dimensional columns, exempts private rows from that pass, and deletes rows whole at the long window. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/jobs/retention.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/jobs/retention.pglite.test.ts))
- db-test `src/lib/server/jobs/retention.pglite.test.ts` (3 selected test groups) — supports claims only (passed, current; covers no invariant) · claims: Desk and retrieval retention delete only expired soft-deleted rows (an ancient live file survives), file revisions are pruned by age, and the audit log keeps recent rows. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/jobs/retention.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/jobs/retention.pglite.test.ts))
- unit-test `src/lib/server/jobs/dbops-refresh.test.ts` — supports claims only (passed, current; covers no invariant) · claims: dbopsRefresh returns 0 without starting an operation unless DBOPS_AUTO_REFRESH_ENABLED is exactly 'true' and Neon is configured, and it checks the flag before Neon. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/jobs/dbops-refresh.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/jobs/dbops-refresh.test.ts))
- db-test `src/lib/server/jobs/runner.pglite.test.ts` — partially verifies (passed, current) · covers single-run-per-job (partly), execution-row-per-run (partly) · claims: A throwing job is stored as its safe diagnostic, never its error text. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/jobs/runner.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/jobs/runner.pglite.test.ts))
- unit-test `src/lib/server/jobs/scheduler.test.ts` — partially verifies (passed, current) · covers registry-order-run-order (partly) · claims: On a persistent host a failing start does not stop the jobs after it, and the interval starts the registry again. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/jobs/scheduler.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/jobs/scheduler.test.ts))

## Proof

- [`/showcases/jobs`](/showcases/jobs)
- [`/admin/jobs`](/admin/jobs) (app route, no showcase) — Registered jobs

## Invariants

- `registry-owns-cadence` [partially verified] The registry owns the job and its cadence; the platform owns only the clock. A host change moves the clock, never a job; a flat-interval host runs every job each tick, so cadence is the least often it runs.
- `registry-order-run-order` [partially verified] Registry insertion order IS the run order of one sweep — producers before consumers (digest before delivery, rollup before cleanup); `runsAfter` holds it when sweeps overlap.
- `standalone-reserved` [partially verified] A job rides the shared due-jobs sweep unless it is marked `standalone`, which is reserved for work dominated by external fetches that would blow the sweep's function-duration ceiling.
- `execution-row-per-run` [partially verified] Every run that ends writes its own `job_execution` row through the one runner, success or failure; the write is best effort, so a job whose rows stop was killed, never started or could not log.
- `idempotent-jobs` [partially verified] Cron delivery is at-least-once — jobs must be idempotent.
- `single-run-per-job` [partially verified] A job never overlaps itself: the runner holds a claim per slug, renewed while the run lives, and a second start is skipped. A second fire after the run ended runs again.

## Emulation notes

- Jobs are a client of domain modules (multi-client core): a job body should call the same domain functions the UI calls.
- Vercel Hobby rejects sub-daily cron schedules at deploy time, so the serverless clock is one daily wake that asks the registry what is due — not one cron entry per job.
- Weekly retention sweeps filter on absolute age, so a skipped Sunday is repaired by the next one instead of leaving a gap.
- For work that must happen once per period, not only never overlap, commit a receipt keyed by (job, period) in the same transaction as the effect, and derive the period from the schedule, not from the arrival time of a late fire.
- Drop the persistent scheduler's import from a serverless build with a build-time constant (`PERSISTENT_HOST_BUILD` in hooks.server.ts): function tracing follows an import whether or not its branch can run.

## Relationships

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.

**Built on by**

- [Data retention policy & purge jobs](/docs/pattern-library/data-retention)
- [Rollup & cleanup jobs](/docs/pattern-library/analytics-rollups)
- [Encryption key ring](/docs/pattern-library/encryption-key-ring)

**Referenced by**

- [Notification router, outbox and delivery worker](/docs/pattern-library/notification-outbox)


---

_Machine-readable record: `job-scheduling` in `pattern-library/registry.json`._
