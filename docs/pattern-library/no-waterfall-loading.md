---
title: "No-waterfall data loading"
description: "Independent operations execute concurrently; sequential waiting requires a real dependency. The same round trips happen either way — only the waiting is…"
category: "Data Velocity"
---

# No-waterfall data loading

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

**Kind:** pattern — build it in the target project

**Category:** Data Velocity · **Tier:** deep · **Maturity (derived):** demonstrated (health: 1 unverified-showcase) · 0/3 invariants verified, 2 partial · **Risk:** low — a reordering of awaits, with no contract change

Independent operations execute concurrently; sequential waiting requires a real dependency. The same round trips happen either way — only the waiting is removed, which is why the fix is free.

**When to use:** Use whenever one request needs several independent resources. Reach for it fourth, after removing the fetch, combining the query, and batching.

**Capabilities:** concurrency · parallel loading · N+1 avoidance · request fan-out

[Explore its composition, dependencies, evidence and adoption plan](/ontology/no-waterfall-loading)

**Needs:** v10r's implementation uses key-value-store, relational-db

## Avoid when

- The second call needs the first one's result — sequential waiting is correct when the dependency is real
- The fetch can be removed, combined into one query or batched — a round trip removed beats a round trip parallelised
- The fan-out is an unbounded list — `Promise.all` over it is a load test aimed at your own database

## Alternatives

- **Eliminate the fetch** — prefer when the response does not actually need the data
- **Combine into one datastore query** — prefer when the independent reads hit the same store and can be answered by one query
- **Batch equivalent operations (one read by the fetched ids)** — prefer when the parallel calls are the same lookup repeated per item — that is N+1, and batching removes the round trips

## Docs

- [docs/blueprint/velocity/data.md#no-waterfall-data-loading](/docs/blueprint/velocity/data) — The ordered strategies; concurrency is fourth, not first ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/velocity/data.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/velocity/data.md))

## Code

- `src/hooks.server.ts` — sessionPopulate runs the revocation check and grant lookup concurrently ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/hooks.server.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/hooks.server.ts))
- `src/lib/server/showcases/velocity/measurements.ts` — The measured serial-vs-parallel comparison ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/showcases/velocity/measurements.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/showcases/velocity/measurements.ts))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/server/showcases/velocity/measurements.test.ts` — partially verifies (passed, current) · covers no-accidental-waterfalls (partly) · claims: The showcase measurements show cache (3 to 1 origin calls), stampede collapse to one rebuild, deferred tail work, stale-while-revalidate with zero origin calls, a breaker stopping at its threshold, bulkhead isolation and a deadline-bounded chain. Every measurement reports both arms with labels and at least two caveat lines, and the waterfall spans match the reported figures. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/showcases/velocity/measurements.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/showcases/velocity/measurements.test.ts))
- db-test `src/lib/server/db/query-budget.gate.pglite.test.ts` — partially verifies (passed, current) · covers no-hot-path-n-plus-one (partly) · claims: A deliberate per-row read is caught as growing with the row count. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/db/query-budget.gate.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/db/query-budget.gate.pglite.test.ts))

## Proof

- [`/showcases/velocity/data`](/showcases/velocity/data)

## Invariants

- `no-accidental-waterfalls` [partially verified] Independent awaits on latency-sensitive paths do not form accidental waterfalls.
- `no-hot-path-n-plus-one` [partially verified] N+1 access patterns do not exist on hot paths.
- `bounded-fan-out` [not verified] Parallelization stays bounded where fan-out could overload a dependency — `Promise.all` over an unbounded list is a load test aimed at your own database.

## Emulation notes

- Concurrency is the fourth strategy, not the first: eliminate the fetch, combine into one query, batch equivalent operations, and only then parallelise. A round trip removed beats a round trip parallelised.
- Measure the origin-call count alongside the clock. Parallelising changes the wall time and nothing else; the counts staying equal is the proof that no work was skipped.

## Relationships

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.


---

_Machine-readable record: `no-waterfall-loading` in `pattern-library/registry.json`._
