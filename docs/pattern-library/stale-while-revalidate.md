---
title: "Stale-while-revalidate"
description: "Shows the last known answer at once and fetches a fresh one behind it."
category: "Data Velocity"
---

# Stale-while-revalidate

> Generated from `pattern-library/registry.json` — change it there and run `bun run patterns:build`.

**Kind:** pattern — build it in the target project

**Category:** Data Velocity · **Tier:** deep · **Maturity (derived):** demonstrated (health: 1 unverified-showcase) · 1/4 invariants verified, 3 partial · **Risk:** medium — the staleness window is a correctness decision, not a tuning knob

A value past its TTL but inside its stale window is returned immediately and refreshed behind the response; a failing refresh leaves the stale value in place rather than turning a slow dependency into a 500.

**When to use:** Use when slightly stale is better than waiting: dashboards, feeds, metadata, public content, aggregate counts. Never for authorization, security state or balances requiring strong consistency.

**Capabilities:** stale-while-revalidate · stale-if-error · background refresh · bounded staleness

[Explore its composition, dependencies, evidence and adoption plan](/ontology/stale-while-revalidate)

**Needs:** conditional key-value-store (when cached values are shared across instances (the refresh claim lives in the shared store); or when concurrent readers or several instances can revalidate the same stale key and more than one instance refreshes the same key (the cross-instance refresh claim); or when concurrent readers or several instances can revalidate the same stale key and more than one instance serves and the shared tier is wanted; one process runs on the memory tier; or when more than one instance serves and the shared tier is wanted; one process runs on the memory tier)

## Avoid when

- The value is authorization, account security state or a balance needing strong consistency — a stale permission is a wrong permission
- The read guards a destructive action, where waiting for a current value beats acting on a slightly stale one
- The host freezes instances after the response and offers no after-response hook — a refresh killed halfway leaves the value stale
- The content can be withdrawn and must vanish at once: a source that throws for withdrawn content is served stale for the whole window

## Alternatives

- **Strict TTL (`staleFor: 0`): recompute on the reader's time once the TTL passes** — prefer when a reader must never see a value past its TTL and paying the recompute latency is acceptable

## Docs

- [docs/blueprint/velocity/data.md#stale-while-revalidate](/docs/blueprint/velocity/data) — The four outcomes and what must never be stale ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/velocity/data.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/velocity/data.md))

## Code

- `src/lib/server/cache/swr.ts` — readThrough: fresh / stale / miss / stale-if-error ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/cache/swr.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/cache/swr.ts))

## Evidence

_What each check covers and its current result (generated ledger)._

- unit-test `src/lib/server/cache/swr.test.ts` (1 selected test group) — verifies (passed, current) · covers explicit-stale-window (partly), revalidation-never-blocks (partly), cold-miss-throws · claims: A cold read computes and reports tier origin; a second read is served from the local tier without recomputing. 50 concurrent cold readers trigger one compute. A failing background refresh leaves the stale value servable on the next read. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/cache/swr.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/cache/swr.test.ts))
- unit-test `src/lib/server/cache/swr.shared.test.ts` — partially verifies (passed, current) · covers revalidation-never-blocks (partly) · claims: Four instances with one stale key run the origin once between them; the other three adopt the stored refresh. 50 concurrent stale readers on one instance send 3 Redis commands (GET, claim, write) instead of one claim each. A failing refresh keeps the stale value served, and another instance refreshes once the claim lapses; a TTL shorter than 30 s still refreshes every TTL. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/cache/swr.shared.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/cache/swr.shared.test.ts))
- unit-test `src/lib/server/cache/stale-window.gate.test.ts` — partially verifies (passed, current) · covers stale-not-security-state (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/cache/stale-window.gate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/cache/stale-window.gate.test.ts))
- unit-test `src/lib/server/cache/withdrawable.test.ts` (1 selected test group) — supports claims only (passed, current; covers no invariant) · claims: Withdrawn text comes back after a failed purge or a late refresh, and stays exposed for the load time plus ttl plus staleFor. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/cache/withdrawable.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/cache/withdrawable.test.ts))

## Proof

- [`/showcases/velocity/data`](/showcases/velocity/data)

## Invariants

- `explicit-stale-window` [partially verified] The staleness window is explicit per policy — a value with no declared window is never served stale.
- `revalidation-never-blocks` [partially verified] Revalidation never blocks the stale response.
- `stale-not-security-state` [partially verified] A stale value is never mistaken for authoritative security state.
- `cold-miss-throws` [verified] A cold miss with a failing origin throws: there is no stale value to fall back to, so the error is the only honest answer.

## Emulation notes

- Send the background refresh through the platform's after-response mechanism, not a dangling promise: on a serverless host the instance can be frozen the moment the response returns, and a refresh killed halfway leaves the value stale forever with clean logs.
- Only one instance should refresh a shared stale key: read the shared tier first (another instance may have refreshed it already), then take a refresh claim held as long as the calculation may take, and read the store again after winning it. Losing the claim means 'keep serving stale', never 'wait'.
- Who may read a cached value is decided by the cache key, not here: see hierarchical-cache (declared-owner-scope, key-encodes-inputs) before caching anything that differs per account.
- The stale window is also the outage tolerance: past it a dead origin is an error. Give the refresh its own time limit, or one hung refresh holds back every later one for that key.

## Relationships

**Builds on (must be available; the target’s own equivalent satisfies it)**

- [Hierarchical cache](/docs/pattern-library/hierarchical-cache) — Staleness windows are declared by the cache policy; SWR is the read behaviour of a cache layer that already exists.
- [Critical path / deferred tail](/docs/pattern-library/critical-path-deferred-tail) — The refresh runs after the response through the deferred tail; any after-response mechanism with the survival rule satisfies it.

**Composes (constituents of its solution)**

- [Singleflight stampede protection](/docs/pattern-library/singleflight) — conditional when concurrent readers or several instances can revalidate the same stale key: Stale reads refresh behind a cross-instance refresh claim and cold misses are coalesced (src/lib/server/cache/swr.ts imports claimRefresh and coalesce); without it N readers of one stale key start N refreshes.

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs).


---

_Machine-readable record: `stale-while-revalidate` in `pattern-library/registry.json`._
