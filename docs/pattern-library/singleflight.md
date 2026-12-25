---
title: "Singleflight stampede protection"
description: "Concurrent callers for one key share one execution, and across instances a refresh claim stops N instances refreshing the same stale key N times — but a cold…"
category: "Data Velocity"
---

# Singleflight stampede protection

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

**Kind:** pattern — build it in the target project

**Category:** Data Velocity · **Tier:** deep · **Maturity (derived):** demonstrated (health: 1 not-run · 1 unverified-showcase) · 3/6 invariants verified, 2 partial · **Risk:** low — degrades to duplicate work, never to a stall

Concurrent callers for one key share one execution, and across instances a refresh claim stops N instances refreshing the same stale key N times — but a cold caller never blocks on a lock, so a failed leader can never become an outage.

**When to use:** Use for expensive cache rebuilds, external provider calls, AI calls, aggregate queries and read-model refreshes — anything where a synchronised expiry produces simultaneous identical work.

**Capabilities:** singleflight · request coalescing · stampede protection · thundering herd

[Explore its composition, dependencies, evidence and adoption plan](/ontology/singleflight)

**Needs:** conditional key-value-store (when more than one instance refreshes the same key (the cross-instance refresh claim); or when more than one instance serves and the shared tier is wanted; one process runs on the memory tier)

## Avoid when

- The work is cheap or never requested concurrently — there is no simultaneous identical work to collapse
- Calls that look alike differ in inputs or intent — coalescing would hand a caller someone else's answer
- The need is reuse across time — coalescing drops entries on settle; that is a cache's job, not this one's

## Alternatives

- **TTL jitter alone** — prefer when the stampede comes from sibling keys expiring together rather than a burst on one key
- **In-process `coalesce` only, without the cross-instance refresh claim** — prefer when the app runs on one instance, or duplicate refreshes across instances are cheap

## Docs

- [docs/blueprint/velocity/data.md#singleflight--stampede-protection](/docs/blueprint/velocity/data) — Why a cold caller never waits ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/velocity/data.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/velocity/data.md))

## Code

- `src/lib/server/cache/singleflight.ts` — coalesce (in-process) + claimRefresh (cross-instance) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/cache/singleflight.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/cache/singleflight.ts))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/server/cache/singleflight.test.ts` (1 selected test group) — verifies (passed, current) · covers equivalent-work-coalesced (partly), dedupe-not-memoize · claims: 100 concurrent coalesce calls on one key run the work once and all receive the same value. A synchronously throwing work function still releases its in-flight key (inFlightCount returns to 0). ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/cache/singleflight.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/cache/singleflight.test.ts))
- unit-test `src/lib/server/cache/singleflight.test.ts` (1 selected test group) — supports claims only (passed, current; covers no invariant) · claims: With Redis mocked to null, claimRefresh resolves true so every caller may refresh. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/cache/singleflight.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/cache/singleflight.test.ts))
- unit-test `src/lib/server/cache/singleflight.test.ts` (1 selected test group) — not executed · covers caller-leaves-alone ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/cache/singleflight.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/cache/singleflight.test.ts))
- unit-test `src/lib/server/cache/singleflight.shared.test.ts` — verifies (passed, current) · covers lock-carries-expiry, redis-failure-proceeds, no-unbounded-waiting (partly) · claims: Of two instances on one simulated Redis, one wins the claim, sent as one SET with NX and EX; a dead holder's claim is granted again at its expiry and not a second before. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/cache/singleflight.shared.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/cache/singleflight.shared.test.ts))

## Proof

- [`/showcases/velocity/data`](/showcases/velocity/data)

## Invariants

- `equivalent-work-coalesced` [partially verified] Only equivalent work is coalesced — same key, same intent — and followers receive the leader's result including its rejection, so nobody silently gets a different answer.
- `no-unbounded-waiting` [partially verified] Stampede protection introduces no unbounded waiting: a caller with nothing to serve computes rather than queues.
- `lock-carries-expiry` [verified] Every distributed lock carries an expiry, so a leader that dies blocks the next refresh for a bounded time rather than forever.
- `redis-failure-proceeds` [verified] A Redis failure lets the refresh proceed — the alternative is a value ageing with nobody allowed to renew it.
- `dedupe-not-memoize` [verified] Coalescing deduplicates, it does not memoize: entries drop on settle.
- `caller-leaves-alone` [not verified] A caller's cancellation ends only that caller's wait; the shared work stops when the last caller leaves, and an abandoned run is neither joined nor cached.

## Emulation notes

- The thousand-to-one collapse happens in-process, because a burst lands on an instance rather than on a cluster. The cross-instance claim is the smaller, second-order win.
- Reserve the distributed claim for the refresh path. A lock a cold caller waits on turns a slow dependency into a queue.
- TTL jitter belongs with this pattern even though it lives in the cache module: desynchronising expiry prevents the stampede that coalescing then has to absorb.
- Give the shared work its own deadline; `coalesce` sets none, and one hung leader holds its key. Work that captures the first caller's deadline or signal hands its cancellation to everyone who joined.

## Relationships

**Builds on (must be available; the target’s own equivalent satisfies it)**

- [Hierarchical cache](/docs/pattern-library/hierarchical-cache) — Refresh claims coordinate the refresh of one cache key across instances.

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.

**Part of**

- [Stale-while-revalidate](/docs/pattern-library/stale-while-revalidate) (conditional)

**Referenced by**

- [Bounded work coalescing](/docs/pattern-library/bounded-work-coalescing)


---

_Machine-readable record: `singleflight` in `pattern-library/registry.json`._
