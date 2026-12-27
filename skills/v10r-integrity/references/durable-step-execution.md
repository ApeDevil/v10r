# Durable step execution

> Generated from `pattern-library/registry.json` by `scripts/agent-skills/build.ts` — do not edit; change the registry and run `bun run skills:build`.

**Kind:** pattern — build it in the target project

**Category:** Durable Execution · **Tier:** deep · **Maturity (derived):** implemented (health: 4 stale · 2 not-run) · 0/7 invariants verified · **Risk:** medium — leases without fences and app-clock leases are the classic failures; both are checked here

Multi-step work that can be killed halfway survives without a workflow engine: a conditional status machine, one claim, a database-clock lease with a reaper, a fence so a stale owner cannot write, and per-step receipts committed with each step's effect.

**When to use:** Use for short, few-step work that outlives a request or can be interrupted — outbox delivery, replaying an approved AI plan, driving an external long-running operation.

**Capabilities:** durable execution · lease and reaper · fencing token · idempotent claim · step receipts · exactly-once database effects · crash recovery

[Explore its composition, dependencies, evidence and adoption plan](https://www.v10r.dev/ontology/durable-step-execution)

**Needs:** required relational-db

## Avoid when

- The work is one statement — a single transaction is already all-or-nothing
- The run needs long sleeps, fan-out or hundreds of steps — that is where a durable-execution platform earns its cost

## Alternatives

- **A durable-execution platform (Vercel Workflow, Temporal, DBOS)** — prefer when runs sleep for days, fan out, or exceed a few dozen steps — and its run state may live outside your database
- **A queue library with its own worker (pg-boss, Graphile Worker)** — prefer when a long-running worker process is available, which serverless Hobby hosting does not give you

## Docs

- `docs/blueprint/integrity/execution.md#durable-step-execution` — The shared contract across outbox, approved plans and branch resets — and where each deviates ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/integrity/execution.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/integrity/execution.md))

## Code

- `src/lib/server/notifications/outbox.ts` — SKIP LOCKED claim, attempts as fence, DB-clock backoff, reclaimStaleDeliveries ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/notifications/outbox.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/notifications/outbox.ts))
- `src/lib/server/db/ai/proposals.ts` — Conditional transitions, DB-clock heartbeat lease, lockExecuting fence, markInterruptedIfStale ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/db/ai/proposals.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/db/ai/proposals.ts))
- `src/lib/server/ai/proposals/execute-proposal.ts` — Receipt per step in the step's own transaction; fence checked first ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/proposals/execute-proposal.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/proposals/execute-proposal.ts))
- `src/lib/server/dbops/operations.ts` — Idempotency key, one-in-flight, status-guarded transitions, poll-only external effect ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/dbops/operations.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/dbops/operations.ts))
- `src/lib/server/test/replay-after-deletion.fixture.ts` — Example server: create, delete and prune with receipts that expire. No v10r route uses it ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/test/replay-after-deletion.fixture.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/test/replay-after-deletion.fixture.ts))
- `src/lib/server/test/replay-after-deletion.postgres.test.ts` — Duplicates and pruning on real PostgreSQL. Run by hand: bun run test:postgres ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/test/replay-after-deletion.postgres.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/test/replay-after-deletion.postgres.test.ts))

## Evidence

_What each check covers and its current result (generated ledger)._

- db-test `src/lib/server/notifications/outbox.pglite.test.ts` — stale · covers conditional-transitions (partly), lease-paired-fence (partly) · claims: A failed delivery is requeued with a backoff inside +/-15% of backoffMs, dead-lettered once the attempt budget is spent, and marked failed when the channel says it is not retryable. claimDeliveries honours the batch size, orders by most overdue, returns nothing for a non-positive size, and returns the joined notification fields under camelCase aliases. reclaimStaleDeliveries requeues a lapsed claim with CLAIM_EXPIRED and a future next attempt, leaves a row inside its lease and rows in any other status alone, and does not bump attempts. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/notifications/outbox.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/notifications/outbox.pglite.test.ts))
- db-test `src/lib/server/db/ai/proposals.pglite.test.ts` — stale · covers conditional-transitions (partly), lease-paired-fence (partly), stable-step-identity (partly), terminal-answers-from-receipts (partly) · claims: approveProposal refuses an expired proposal without stamping an approver, markExecuting refuses a proposal that expired after approval, and getProposalWithExpiry reports expiry from the database clock. A source-shape assertion pins that both granting statements bound expiry with sql`now()` through one notExpired() helper and never with new Date(). ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/db/ai/proposals.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/db/ai/proposals.pglite.test.ts))
- db-test `src/lib/server/ai/proposals/execute-proposal.pglite.test.ts` — stale · covers receipt-same-transaction (partly), lease-paired-fence (partly), stable-step-identity (partly), terminal-answers-from-receipts (partly) · claims: executeProposal runs every step, writes one receipt per step with indexes [0, 1], marks the proposal executed and saves a deterministic receipt message in the conversation. The plan stops at the first step that is not ok, keeps the earlier step's effect, names a version conflict as 'conflict', and reports later steps as not run. receiptText renders a failed plan deterministically from the receipts, including 'nothing was rolled back' and 'not run' lines. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/proposals/execute-proposal.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/proposals/execute-proposal.pglite.test.ts))
- db-test `src/lib/server/dbops/operations.pglite.test.ts` — stale · covers conditional-transitions (partly), external-effects-declared (partly) · claims: The partial-unique index blocks a second in-flight refresh with ConflictError and leaves exactly one row, and the lock is freed once the prior operation is terminal. A failed Neon operation marks the dbops operation failed with an error message. The public operation projection exposes a neonOpCount and omits devBranchId, parentBranchId, neonOperationIds and neonOpStatuses. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/dbops/operations.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/dbops/operations.pglite.test.ts))
- db-test `src/lib/server/test/replay-after-deletion.pglite.test.ts` — not executed · covers late-retry-refused (partly) · claims: A deleted note comes back when its receipt is deleted with it, or is pruned while the server does not ask for the age of the request. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/test/replay-after-deletion.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/test/replay-after-deletion.pglite.test.ts))
- db-test `src/lib/server/test/planted-faults.pglite.test.ts` (1 selected test group) — not executed · claims: Seven faulty servers, such as one that prunes an hour early, are each noticed; two correct ones raise no alarm. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/test/planted-faults.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/test/planted-faults.pglite.test.ts))

## Invariants

- `conditional-transitions` [not verified] Every transition is conditional on the state it leaves; matching no row is a lost race, not an error.
- `lease-paired-fence` [not verified] A lease is always paired with a fence — without one a stalled owner commits behind a terminal status.
- `receipt-same-transaction` [not verified] A step's receipt commits in the same transaction as its database effect.
- `stable-step-identity` [not verified] Step identity is stable across retries (a position in a frozen payload or a row id), never a count of calls made.
- `terminal-answers-from-receipts` [not verified] A terminal run answers repeats from its receipts and never re-executes.
- `external-effects-declared` [not verified] External effects are at-least-once unless the API takes an idempotency key — each implementation says which.
- `late-retry-refused` [not verified] A receipt outlives the record it created, and a request too old to still have a receipt is refused, never executed.

## Emulation notes

- Take lease time from the database clock, the same clock the claim predicate reads (`clock_timestamp()` inside a transaction, where `now()` stands still); an instance's Date.now() is a second, skewable opinion.
- Put the fence in the data, not in the platform: Vercel's maxDuration happens to kill a stalled run, a persistent host does not — lock the run row inside each step's transaction and refuse unless it is still yours. A fence on the status alone is safe only for runs that never start again; with retries compare the attempt.
- Never re-issue an external call you cannot key idempotently; poll the operation you started instead (dbops), or accept duplicates explicitly (notifications). If the starting call itself times out there is nothing to poll: mark it as sent before the call, then treat the outcome as unknown, look it up by your own reference, repeat under the same key while the service still honours it, or stop for a person.
- Heal lazily on read where nothing else needs the slot — a dead run discovered on the next status request needs no extra cron.
- Give every external call its own time limit, shorter than the lease: one hanging send otherwise stops the worker, and its late report meets the fence.
- Expire a receipt at the request's own issue time plus the window, give it no foreign key to the record, claim the key first and only then read the age with `clock_timestamp()`. Not needed where repeating ends in the same state, such as setting a value.

## Relationships

**Assumes (platform conventions in scope)**

- [Multi-client core](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/multi-client-core.md) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs).

**Part of**

- [Deskbot approval gate](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/deskbot-approval-gate.md) (required)

**Referenced by**

- [Bounded work coalescing](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/bounded-work-coalescing.md)


---

_Machine-readable record: `durable-step-execution` in `pattern-library/registry.json`._
