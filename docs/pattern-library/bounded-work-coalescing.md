---
title: "Bounded work coalescing"
description: "Expensive work is admitted in one step: a request whose whole identity (every output-changing input and the owner's scope) matches a run in flight joins it…"
category: "Runtime Velocity"
---

# Bounded work coalescing

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

**Kind:** pattern — build it in the target project

**Category:** Runtime Velocity · **Tier:** deep · **Maturity (derived):** demonstrated · 4/5 invariants verified, 1 partial · **Risk:** low — degrades to a refusal the caller sees, never to a duplicate expensive run or a stall

Expensive work is admitted in one step: a request whose whole identity (every output-changing input and the owner's scope) matches a run in flight joins it without a new allocation, distinct work takes a slot from a declared budget, and past the budget it is refused before anything is allocated. No implicit queue, no result across owners.

**When to use:** Use for work that costs a worker, seconds of CPU or a large memory peak per run (renders, exports, auditions, builds on request), where both identical requests arrive together and unrelated requests can exhaust the machine.

**Capabilities:** bounded work coalescing · work admission · duplicate work elimination · concurrency budget for expensive work

[Explore its composition, dependencies, evidence and adoption plan](/ontology/bounded-work-coalescing)

## Avoid when

- The work is cheap: the bookkeeping costs more than an occasional duplicate run
- The caller cannot name every input that changes the output, or whose result it is: joining would hand someone another's answer
- The work must outlive the request or retry after a crash: that is durable step execution or a job, not an in-flight join
- The duplicate is a cache rebuild after expiry: singleflight already joins it, and a loser there should compute rather than be refused

## Alternatives

- **Singleflight alone** — prefer when distinct keys are cheap enough to run without a concurrency budget
- **A bulkhead alone** — prefer when identical concurrent requests are rare, so running them twice costs little
- **A durable job queue with deduplication** — prefer when the caller can wait for a later result and the work must survive restarts

## Docs

- [docs/blueprint/velocity/runtime.md#bounded-work-coalescing](/docs/blueprint/velocity/runtime) — Join, admit or refuse in one step; cancellation and scope ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/velocity/runtime.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/velocity/runtime.md))

## Code

- `src/lib/server/resilience/work-coalescing.ts` — defineWorkCoalescing: in-process reference implementation and fixture ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/resilience/work-coalescing.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/resilience/work-coalescing.ts))
- `src/lib/server/resilience/errors.ts` — The refusal a caller receives ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/resilience/errors.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/resilience/errors.ts))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/server/resilience/work-coalescing.test.ts` (1 selected test group) — verifies (passed, current) · covers exact-identity-joins (partly), admission-atomic, refuse-not-queue, shared-outcome-not-memoized, leave-without-cancelling · claims: Three concurrent requests for one identity start the work once; a third distinct request at a budget of two is refused with bulkhead_full before its work starts. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/resilience/work-coalescing.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/resilience/work-coalescing.test.ts))

## Invariants

- `exact-identity-joins` [partially verified] A request joins a run only when its whole identity matches: every input that changes the output and the owner or authorization scope. A result is never shared across scopes.
- `admission-atomic` [verified] Lookup, admission and registration of a run are one step: equal work never starts twice and distinct work never exceeds the declared budget.
- `refuse-not-queue` [verified] Past the budget, distinct work is refused before anything is allocated; there is no implicit queue and no unbounded waiting. Joining equal work takes no slot.
- `shared-outcome-not-memoized` [verified] Every participant receives the run's own result or rejection, and nothing is kept once it settles: the next request after a failure starts fresh.
- `leave-without-cancelling` [verified] A participant that leaves does not cancel the others; the work is signalled to stop only when the last participant has left, from then on nobody can join it, and its slot is released only when the work settles.

## Emulation notes

- Build the identity from the derivation inputs (source revision, parameters, toolchain) and the owner scope, then hash it; never from the request URL alone. Identity and work read one private copy of the job, the shared result is read-only, and an invalid budget is refused. An adopting audio renderer joined concurrent render and audition requests this way: three workers became one, and the master stayed sample-identical.
- Set the budget from what one run measurably holds (workers, peak memory), and refuse with a status the caller can act on. A queue in front of the budget is a backlog nobody can see.
- In-process this bounds one instance. Across processes the same rule needs a shared claim with an expiry and a lock around admission, and stale claims must be reclaimable after a crash.

## Relationships

**References (context only, never a step)**

- [Singleflight stampede protection](/docs/pattern-library/singleflight) — Joins equal work too, but leaves distinct keys unbounded and lets a loser compute: right for cache rebuilds, not for expensive runs.
- [Resilience policy](/docs/pattern-library/resilience-policy) — Its bulkhead caps concurrency but runs identical requests twice; this decides joining and admission in one step and refuses instead of queuing.
- [Derivation key](/docs/pattern-library/derivation-key) — The work identity is a derivation key: every input that changes the output, so a join is always a correct answer.
- [Durable step execution](/docs/pattern-library/durable-step-execution) — Work that must survive the request or a crash belongs there; a join here ends with its participants.

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.

**Referenced by**

- [Data Computation Efficiency](/docs/pattern-library/data-computation-efficiency)
- [Scale-Appropriate Architecture](/docs/pattern-library/scale-appropriate-architecture)
- [Cost-Efficient Design](/docs/pattern-library/cost-efficient-design)


---

_Machine-readable record: `bounded-work-coalescing` in `pattern-library/registry.json`._
