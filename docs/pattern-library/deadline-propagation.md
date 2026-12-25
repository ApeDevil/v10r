---
title: "Deadline propagation"
description: "A latency budget stamped once at the edge, from which every downstream operation takes what is LEFT rather than a fresh window of its own — so the request has…"
category: "Runtime Velocity"
---

# Deadline propagation

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

**Kind:** pattern — build it in the target project

**Category:** Runtime Velocity · **Tier:** deep · **Maturity (derived):** demonstrated (health: 1 unverified-showcase) · 2/5 invariants verified, 3 partial · **Risk:** medium — a wrong deadline turns a slow success into a failure

A latency budget stamped once at the edge, from which every downstream operation takes what is LEFT rather than a fresh window of its own — so the request has a stated bound instead of the sum of independently-chosen timeouts.

**When to use:** Use when a request or job calls external APIs, AI providers, distributed services, several databases in sequence, or anything that retries.

**Capabilities:** deadline propagation · timeout budget · cancellation · bounded request latency

[Explore its composition, dependencies, evidence and adoption plan](/ontology/deadline-propagation)

**Needs:** v10r's implementation uses relational-db

## Avoid when

- The request makes one flat call with no nesting or retries, so its own timeout already states the bound
- No leaf will take a child budget and honour it — stamping the deadline alone bounds nothing
- You need the work cancelled, not just the wait — a deadline stops waiting while ignored work runs on

## Alternatives

- **a single per-call timeout (AbortSignal.timeout)** — prefer when the operation is one call with no nested or retried work beneath it

## Docs

- [docs/blueprint/velocity/runtime.md#deadline-propagation](/docs/blueprint/velocity/runtime) — Why the clamp in child() is the whole pattern ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/velocity/runtime.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/velocity/runtime.md))

## Code

- `src/lib/server/http/deadline.ts` — startDeadline, child() clamping, run() with the pre-race catch ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/http/deadline.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/http/deadline.ts))
- `src/lib/server/jobs/bot-ranges-refresh.ts` — Real adoption: ten feeds under one 50s budget instead of ten independent timeouts ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/jobs/bot-ranges-refresh.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/jobs/bot-ranges-refresh.ts))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/server/http/deadline.test.ts` — verifies (passed, current) · covers every-timeout-bounded (partly), child-clamped-to-parent (partly), bounds-wait-not-work · claims: remainingMs only shrinks and floors at zero; an expired or zero budget refuses to start work. run() aborts the signal it handed the work with a DeadlineExceededError reason and mints AbortSignal.timeout with whole milliseconds. With timers firing 8ms early, run() does not reject before the deadline has expired. DeadlineExceededError maps to status 504. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/http/deadline.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/http/deadline.test.ts))
- unit-test `src/lib/server/store/storage-outage.test.ts` (1 selected test group) — partially verifies (passed, current) · covers retry-shares-budget (partly), every-timeout-bounded (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/store/storage-outage.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/store/storage-outage.test.ts))
- unit-test `src/lib/server/retrieval/embedding-outage.test.ts` (1 selected test group) — partially verifies (passed, current) · covers every-timeout-bounded (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/retrieval/embedding-outage.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/retrieval/embedding-outage.test.ts))
- unit-test `src/lib/server/resilience/retry.test.ts` (1 selected test group) — verifies (passed, current) · covers retry-shares-budget ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/resilience/retry.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/resilience/retry.test.ts))
- db-test `src/lib/server/jobs/bot-ranges-refresh.pglite.test.ts` — partially verifies (passed, current) · covers fallback-per-leaf (partly) · claims: Hanging feeds spend one shared budget: only the first source's three documents are requested, and the failure names the exhausted run. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/jobs/bot-ranges-refresh.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/jobs/bot-ranges-refresh.pglite.test.ts))

## Proof

- [`/showcases/velocity/runtime`](/showcases/velocity/runtime)

## Invariants

- `every-timeout-bounded` [partially verified] Every timeout value is bounded — there is no operation whose wait is unstated.
- `child-clamped-to-parent` [partially verified] A child operation may not exceed its parent's deadline, whatever it asks for. The clamp is in one place so no call site can opt out of it.
- `retry-shares-budget` [verified] A retry consumes the same budget as the attempt it replaces. This is the rule that makes retry-plus-timeout composable instead of multiplicative.
- `fallback-per-leaf` [partially verified] Fallback behaviour is defined per leaf, not inherited. What to return when the budget runs out is domain knowledge.
- `bounds-wait-not-work` [verified] A deadline bounds the WAIT, not the work: an operation that ignores its AbortSignal still runs to completion, so its promise must carry a catch before anything races it.

## Emulation notes

- Stamp the deadline at the outermost edge — first or second in the middleware chain. A budget that starts partway through bounds a subset of the request, and every slice taken from it is then wrong in the one direction that matters.
- `child(maxMs)` grants the SMALLER of what was asked and what is left. That single clamp, and not the timeouts themselves, is what makes the total bound hold.
- `reserveMs` is what stops a leaf from finishing its dependency call with no budget left to use the result. Reserve for the work that happens AFTER the child, not for safety margin.
- Every leaf needs a minimum useful budget. Without one, 'the budget ran out' is a boundary condition — the last call starts with a fraction of a millisecond and is abandoned before it can return.
- Attach the catch to the abandoned work BEFORE racing it. Once the race rejects nothing is listening, and on Vercel an unhandled rejection can take the process down (SvelteKit #9785).
- Adoption is per leaf and incremental. Stamping the budget is cheap; nothing is actually bounded until a leaf takes a child and honours it, so record which leaves have rather than implying coverage.
- Build the timeout error after the await, not before the call and not in the timer. Inside a bulkhead the place must follow the work, not the wait: put the deadline around the pool and pass its signal on.

## Relationships

**References (context only, never a step)**

- [Resilience policy](/docs/pattern-library/resilience-policy) — Retries and timeouts of the resilience policy spend the propagated budget; each works without the other.

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.

**Part of**

- [External service runtime](/docs/pattern-library/external-service-runtime) (required)

**Built on by**

- [Multi-source aggregation](/docs/pattern-library/multi-source-aggregation)


---

_Machine-readable record: `deadline-propagation` in `pattern-library/registry.json`._
