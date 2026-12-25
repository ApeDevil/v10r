---
title: "Query budget and N+1 proof"
description: "Database round trips counted per request by the driver's own logger, and per operation by a gate that runs each one over two data sizes — because N+1 is a…"
category: "Data Velocity"
---

# Query budget and N+1 proof

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

**Kind:** pattern — build it in the target project

**Category:** Data Velocity · **Tier:** deep · **Maturity (derived):** demonstrated · 2/6 invariants verified, 2 partial · **Risk:** low — measurement and gating only; the runtime census changes no behaviour

Database round trips counted per request by the driver's own logger, and per operation by a gate that runs each one over two data sizes — because N+1 is a claim about how cost SCALES, which no single request can settle.

**When to use:** Use on any user-facing path that touches a datastore, and on every list endpoint without exception.

**Capabilities:** query budget · N+1 detection · round-trip counting · EXPLAIN · index verification

[Explore its composition, dependencies, evidence and adoption plan](/ontology/query-budget)

**Needs:** required relational-db

## Avoid when

- The path touches no datastore or is not user-facing and latency-sensitive — there is no round-trip count to defend
- No test can run the operation over two data sizes — a runtime count alone cannot prove or rule out N+1

## Alternatives

- **A runtime per-request query counter alone (the census as a tripwire)** — prefer when catching the request that suddenly makes ninety queries is enough and nobody needs N+1 proved
- **EXPLAIN ANALYZE by hand on the suspect query** — prefer when the question is why one query is slow, not how many round trips an operation makes

## Docs

- [docs/blueprint/velocity/data.md#query-budget-and-hot-query-proof](/docs/blueprint/velocity/data) — Why the runtime census is a tripwire and only the gate is a proof ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/velocity/data.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/velocity/data.md))

## Code

- `src/lib/server/db/query-census.ts` — AsyncLocalStorage-scoped counter fed by Drizzle's logger; shape normalization collapses parameter lists ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/db/query-census.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/db/query-census.ts))
- `src/lib/server/db/query-budget.ts` — The registered operations and their measured round-trip budgets ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/db/query-budget.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/db/query-budget.ts))
- `scripts/perf/db-explain.ts` — EXPLAIN ANALYZE over the hot queries; scores vector_query_ms from the executor's own timing ([GitHub](https://github.com/ApeDevil/v10r/blob/main/scripts/perf/db-explain.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/scripts/perf/db-explain.ts))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- db-test `src/lib/server/db/query-budget.gate.pglite.test.ts` — verifies (passed, current) · covers n-plus-one-is-scaling, flat-round-trips (partly), budget-is-measured · claims: The gate drives exactly the set of registered budgeted operations, through the same census logger the production db wires up. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/db/query-budget.gate.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/db/query-budget.gate.pglite.test.ts))
- unit-test `src/lib/server/db/query-census.test.ts` — partially verifies (passed, current) · covers census-free-outside-scope (partly), n-plus-one-is-scaling (partly) · claims: The census counts every statement in its scope at any async depth, including through queryCensusLogger.logQuery, reports the most repeated shape, and keeps counting after it stops recording shapes at MAX_OBSERVED_SHAPES. queryShape normalises whitespace, literals and numbers, keeps different statements apart and bounds the shape to 300 characters. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/db/query-census.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/db/query-census.test.ts))
- db-test `src/lib/server/perf/screen-read-growth.pglite.test.ts` (3 selected test groups) — supports claims only (passed, current; covers no invariant) · claims: Each listed screen sends the same statements and reads a bounded number of rows at 200 and 2,000 rows; exact totals are left out. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/perf/screen-read-growth.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/perf/screen-read-growth.pglite.test.ts))

## Invariants

- `n-plus-one-is-scaling` [verified] N+1 is defined by SCALING, not by repetition: the same statement twice may be two legitimate lookups, and only a second data size can tell them apart.
- `budget-is-measured` [verified] A declared budget is the number that was measured on the day it was accepted, never an estimate.
- `flat-round-trips` [partially verified] A registered operation costs the same number of round trips at any row count.
- `census-free-outside-scope` [partially verified] Instrumentation is free when nobody is counting — outside a census scope the observer is one context lookup and a return.
- `unregistered-means-unmeasured` [not verified] The absence of an operation from the registry means nobody measured it, never that it is fine.
- `seqscan-reported-first` [not verified] A vector query that fell back to a sequential scan is reported as an unused index, ahead of its milliseconds — the two have different fixes.

## Emulation notes

- Count at the DRIVER, not at the call sites. An ORM's logger hook is the only seam that sees every statement from every domain, including the session lookup nobody wrote and therefore nobody counts.
- Normalize parameter lists to one shape. `id IN ($1,$2,$3)` and `id IN ($1..$30)` are the same batched read, and a normalizer that told them apart would report every batch as new — exactly backwards, since batching is the fix.
- Count round trips, not milliseconds. A logger that fires before execution has no duration to give, and EXPLAIN ANALYZE answers "why is this slow" far better than a wall clock around a network call.
- Put the gate's control inside the gate. A detector that has never caught a failure is not known to work: include one deliberately N+1 access pattern and require the census to catch it.
- Wrap the counter ABOVE authentication in the middleware chain. Auth is the request's least visible query, and a counter that starts below it reports every request as cheaper than it was.
- Keep the per-request ceiling generous. It is a tripwire for the request that suddenly makes ninety queries, not a budget anyone is held to — those are per-operation and asserted where they can be proved.
- Trace amplification across service boundaries, not only inside one: a page that calls a backend may repeat session or deployment lookups at every hop. Tell N+1 (grows with data) from a repeated legitimate call (constant but duplicated); an adopting project found both and recorded them as open findings with tests to write, not as fixed.
- A flat statement count can still read the whole table. Count rows at two sizes too, and make `ORDER BY` match the index's null order.

## Relationships

**Builds on (must be available; the target’s own equivalent satisfies it)**

- [Performance budget and ratchet](/docs/pattern-library/performance-budget-ratchet) — The measured round-trip budgets are ceilings held by a ratchet; any ratchet the target runs satisfies it.

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.

**Referenced by**

- [Data Movement Efficiency](/docs/pattern-library/data-movement-efficiency)
- [Data Computation Efficiency](/docs/pattern-library/data-computation-efficiency)
- [Cost-Efficient Design](/docs/pattern-library/cost-efficient-design)
- [Resource-consumption contract](/docs/pattern-library/resource-consumption-contract)


---

_Machine-readable record: `query-budget` in `pattern-library/registry.json`._
