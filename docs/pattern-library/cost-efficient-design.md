---
title: "Cost-Efficient Design"
description: "Cost is a quality of software: the cost of an operation is demand × amplification × resources per unit × unit price, and the design work is on amplification…"
category: "Architecture & Request Pipeline"
---

# Cost-Efficient Design

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** principle — apply it to the work; it builds nothing and is never a step to build first

**Category:** Architecture & Request Pipeline · **Tier:** light · **Maturity (derived):** planned · **Risk:** low — a review discipline; the patterns it references carry the code

Cost is a quality of software: the cost of an operation is demand × amplification × resources per unit × unit price, and the design work is on amplification and resources. Seven questions in order (eliminate, reuse, place, reduce, contain, degrade, verify) and a resource-consumption contract per claim; efficiency is not safety, which needs a limit outside the application.

**When to use:** Read before adding a public page, an endpoint, a query parameter, a call to a metered or free-tier service, a retry, or a log line on a request path; and before choosing where a computation runs. Start here, then resource-entitlement for who may spend, resource-consumption-contract for the bound, resource-adaptive-architecture for running short. It weighs cost, not benefit: decide first what the feature is worth.

**Capabilities:** cost model · cost growth classes · seven-question review · resource-consumption contracts

[Explore its composition, dependencies, evidence and adoption plan](/ontology/cost-efficient-design)

## Avoid when

- The work runs rarely, by hand, on a machine already paid for: correctness and clarity decide, and a cost review adds only ceremony
- The bill must be capped now: set the provider's spend limit first, since no design inside the application bounds an invoice

## Alternatives

- **Provider budgets, alerts and a pause** — prefer when the question is the most that can be billed, not how the work grows with demand

## Docs

- [docs/foundation/cost-efficient-design.md](/docs/foundation/cost-efficient-design) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/foundation/cost-efficient-design.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/foundation/cost-efficient-design.md))
- [docs/stack/ops/cost-safety.md](/docs/stack/cost-safety) — The rules, the incident and how to stop a project by hand ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/stack/ops/cost-safety.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/stack/ops/cost-safety.md))
- [docs/foundation/cost-exposure-inventory.md](/docs/foundation/cost-exposure-inventory) — This repository audited against the principle (CED-02) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/foundation/cost-exposure-inventory.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/foundation/cost-exposure-inventory.md))
- [docs/foundation/cost-efficient-design-adoption.md](/docs/foundation/cost-efficient-design-adoption) — Order, transfer and the evidence adopting projects reported back ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/foundation/cost-efficient-design-adoption.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/foundation/cost-efficient-design-adoption.md))

## Relationships

**References (context only, never a step)**

- [Static delivery](/docs/pattern-library/static-delivery) — Elimination: a page that is the same for every visitor is a file, the largest single saving measured here.
- [Bounded address space](/docs/pattern-library/bounded-address-space) — Containment of the address space a crawler can make the server render; the defect behind the December 2026 incident.
- [Resource-consumption contract](/docs/pattern-library/resource-consumption-contract) — How a cost claim is kept true: a typed declaration with a gate.
- [Bounded observability](/docs/pattern-library/bounded-observability) — Degradation without a second bill: failures that repeat per request are logged once per interval.
- [Rate limiting](/docs/pattern-library/rate-limiting) — Containment per caller; a limiter that still counts when its store is gone.
- [Hierarchical cache](/docs/pattern-library/hierarchical-cache) — Reuse: cache only where recomputing costs more than asking the cache.
- [Query budget and N+1 proof](/docs/pattern-library/query-budget) — Reduction and verification of database round trips per operation.
- [Performance budget and ratchet](/docs/pattern-library/performance-budget-ratchet) — Verification: cost regression held by ratchets on the built output.
- [Resilience policy](/docs/pattern-library/resilience-policy) — Containment of retries, concurrency and deadlines toward dependencies.
- [Bounded work coalescing](/docs/pattern-library/bounded-work-coalescing) — Reuse and containment for expensive local work: equal requests join one run, distinct ones stay within a budget.
- [Reproducible artifact build](/docs/pattern-library/reproducible-artifact-build) — Build and deployment: an input-derived identity lets an unchanged build change nothing.
- [Adaptive spatial rendering](/docs/pattern-library/adaptive-spatial-rendering) — Client presentation: draw on demand, settle, and stop drawing when nothing changes.
- [Asset delivery pipeline](/docs/pattern-library/asset-delivery-pipeline) — Transfer: optimized delivery representations derived from canonical originals.
- [Data retention policy & purge jobs](/docs/pattern-library/data-retention) — Storage: what grows with use has an owner and a reclamation policy.
- [Data Movement Efficiency](/docs/pattern-library/data-movement-efficiency) — Movement: what crosses a boundary per useful operation, moved when used, selected at the source and under a ceiling per class of bytes.
- [Data Computation Efficiency](/docs/pattern-library/data-computation-efficiency) — Computation: what is done on data per useful operation, expensive output after the limit and the plan before a rewrite.
- [Resource Entitlement](/docs/pattern-library/resource-entitlement) — Allocation: who may spend a scarce resource, per caller class from validated identity, with public reading open to all.
- [Data Meaning Efficiency](/docs/pattern-library/data-meaning-efficiency) — Meaning: a count kept as an aggregate where a count is enough, every measure declared, unknown never zero.
- [Resource-Adaptive Architecture](/docs/pattern-library/resource-adaptive-architecture) — The reading over time: criticality per operation, budgets in layers, and optional work prepared as pressure rises.
- [Intent-Driven Execution](/docs/pattern-library/intent-driven-execution) — The reading of when work starts: a guess never runs a function, and work started on intent ends itself.
- [Adaptive feature supply](/docs/pattern-library/adaptive-feature-supply) — A measured trade in client transfer: less startup code against a wait at every opening, decided against an eager twin.

**Specialized by**

- [Data Movement Efficiency](/docs/pattern-library/data-movement-efficiency)
- [Data Computation Efficiency](/docs/pattern-library/data-computation-efficiency)
- [Resource Entitlement](/docs/pattern-library/resource-entitlement)
- [Data Meaning Efficiency](/docs/pattern-library/data-meaning-efficiency)

**Referenced by**

- [Adaptive feature supply](/docs/pattern-library/adaptive-feature-supply)
- [Resource-Adaptive Architecture](/docs/pattern-library/resource-adaptive-architecture)
- [Scale-Appropriate Architecture](/docs/pattern-library/scale-appropriate-architecture)
- [Software Assurance](/docs/pattern-library/software-assurance)
- [Risk-Proportionate Assurance](/docs/pattern-library/risk-proportionate-assurance)
- [Static delivery](/docs/pattern-library/static-delivery)
- [Bounded address space](/docs/pattern-library/bounded-address-space)
- [Resource-consumption contract](/docs/pattern-library/resource-consumption-contract)
- [Bounded observability](/docs/pattern-library/bounded-observability)


---

_Machine-readable record: `cost-efficient-design` in `pattern-library/registry.json`._
