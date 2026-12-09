---
title: "Compute and data locality"
description: "A locality map derived from the environment rather than typed into a table: which region each system runs in, which of them are not observable at all, and the…"
category: "Runtime Velocity"
---

# Compute and data locality

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** Runtime Velocity · **Tier:** light · **Maturity (derived):** demonstrated · **Risk:** medium — a locality change is a deployment change

A locality map derived from the environment rather than typed into a table: which region each system runs in, which of them are not observable at all, and the cross-region hops one request actually pays.

**When to use:** Use when the architecture contains remote databases, caches, object storage or AI providers — which is to say, almost always on serverless.

**Capabilities:** deployment locality · region placement · cross-region latency · locality probe

[Explore its composition, dependencies, evidence and adoption plan](/ontology/compute-locality)

## Docs

- [docs/blueprint/velocity/runtime.md#compute-and-data-locality](/docs/blueprint/velocity/runtime) — Why the map is derived, and the open question it raises ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/velocity/runtime.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/velocity/runtime.md))

## Code

- `src/lib/server/perf/locality.ts` — Region extraction that keeps the credential it was derived from out of its output ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/perf/locality.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/perf/locality.ts))
- `scripts/perf/locality.ts` — bun run perf:locality — the renderer ([GitHub](https://github.com/ApeDevil/v10r/blob/main/scripts/perf/locality.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/scripts/perf/locality.ts))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/server/perf/locality.test.ts` — supports claims only (passed, current; covers no invariant) · claims: neonRegion and upstashRegion extract the region from synthetic hosts and return null when none is derivable. describeLocality output contains neither the password, the endpoint id nor the Upstash host it was derived from. describeLocality lists all five providers and distinguishes configured-but-not-derivable from not configured. R2 is the only non-blocking critical-path hop and every hop has a note. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/perf/locality.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/perf/locality.test.ts))

## Relationships

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.

**Referenced by**

- [Data Computation Efficiency](/docs/pattern-library/data-computation-efficiency)


---

_Machine-readable record: `compute-locality` in `pattern-library/registry.json`._
