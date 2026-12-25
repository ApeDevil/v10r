---
title: "Performance scenario harness"
description: "Representative paths driven under one adverse condition at a time — cold cache, expiry burst, hanging dependency, failing dependency, concurrency, refusal …"
category: "Velocity Measurement"
---

# Performance scenario harness

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

**Kind:** pattern — build it in the target project

**Category:** Velocity Measurement · **Tier:** deep · **Maturity (derived):** demonstrated · 1/5 invariants verified, 2 partial · **Risk:** low — a measurement harness, not runtime code

Representative paths driven under one adverse condition at a time — cold cache, expiry burst, hanging dependency, failing dependency, concurrency, refusal — with the deterministic columns gated and the timings only reported. A system is not proven fast because localhost is fast.

**When to use:** Use once the obvious latency work is done and the remaining risk is behaviour under failure and load rather than in the happy path.

**Capabilities:** scenario testing · load behaviour · failure testing · resilience proof

[Explore its composition, dependencies, evidence and adoption plan](/ontology/scenario-harness)

**Needs:** v10r's implementation uses key-value-store

## Avoid when

- The happy-path latency work is not done yet — the harness is for behaviour under failure and load after that
- There is no real cache or resilience mechanism to drive — a harness that reimplements one proves only itself
- The condition needs a real deployment, network, corpus or browser (cold compute, slow network, large dataset)

## Alternatives

- **unit tests of each resilience and cache module** — prefer when one mechanism's logic needs proving, not its behaviour under an adverse condition end to end
- **a load test against a real deployment** — prefer when the condition is cold compute, network latency or large-dataset behaviour a simulated dependency cannot reproduce

## Docs

- [docs/blueprint/velocity/measurement.md#performance-scenario-harness](/docs/blueprint/velocity/measurement) — The committed run, and which rows of the grid are still empty ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/velocity/measurement.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/velocity/measurement.md))

## Code

- `src/lib/server/perf/scenarios.ts` — Nine scenarios against the real mechanisms, plus the committed-run comparison ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/perf/scenarios.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/perf/scenarios.ts))
- `scripts/perf/scenarios.ts` — The door: spawns the gate in write mode, because the harness needs Vite to resolve $app/env ([GitHub](https://github.com/ApeDevil/v10r/blob/main/scripts/perf/scenarios.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/scripts/perf/scenarios.ts))
- `scripts/perf/external-comparison/README.md` — The in-house resilience code beside Cockatiel, on the same scenarios ([GitHub](https://github.com/ApeDevil/v10r/blob/main/scripts/perf/external-comparison/README.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/scripts/perf/external-comparison/README.md))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/server/perf/scenarios.gate.test.ts` — verifies (passed, current) · covers deterministic-columns-compared, one-code-path (partly), no-shared-cache-tier (partly) · claims: Every declared scenario runs and has a committed result. The slow-dependency scenario ends deadline-exceeded in under 200ms. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/perf/scenarios.gate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/perf/scenarios.gate.test.ts))

## Invariants

- `deterministic-columns-compared` [verified] Deterministic and reported columns are kept apart: origin counts and outcomes are compared with the committed run, latency never is. The one timing assertion is an order-of-magnitude bound on a hanging dependency.
- `unreproducible-only-reported` [not verified] A scenario that cannot be measured reproducibly is reported, not gated — the same stance that keeps cold-start time off the ratchet list.
- `one-code-path` [partially verified] The recorded numbers and the asserted numbers come from one code path, so the committed file cannot describe a run nobody checked.
- `no-shared-cache-tier` [partially verified] The harness runs without the shared cache tier, so a lab measurement never depends on whether a network service was reachable.
- `uncovered-conditions-named` [not verified] Uncovered conditions are named rather than left blank — a grid with unstated gaps reads as full coverage.

## Emulation notes

- Split every result into a column a machine can assert and a column only a human can read. Gating latency on a shared runner is how a performance suite becomes a flaky suite and then a deleted one.
- Make one condition adverse per scenario. Two at once produces a number nobody can attribute, which is the failure mode of most load tests.
- Commit the results the way a bundle snapshot is committed. The value is the diff: a behaviour change then arrives as a reviewed line rather than as a number that quietly moved.
- Give the patterns with no demonstrable UI their only proof here. Load shedding's success looks like nothing happening, so a scenario row is what an honest measurement of it actually is.
- Drive the REAL mechanisms. A harness that reimplements the pattern proves the harness works; if the runtime cannot load the real modules, fix the runtime rather than the scope.

## Relationships

**Builds on (must be available; the target’s own equivalent satisfies it)**

- [Performance budget and ratchet](/docs/pattern-library/performance-budget-ratchet) — Deterministic columns are gated against committed ceilings.

**References (context only, never a step)**

- [Resilience policy](/docs/pattern-library/resilience-policy) — Its hanging- and failing-dependency scenarios exercise the resilience policy; that is evidence for the policy, not a prerequisite.

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.


---

_Machine-readable record: `scenario-harness` in `pattern-library/registry.json`._
