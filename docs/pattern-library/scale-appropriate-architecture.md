---
title: "Scale-Appropriate Architecture"
description: "An architecture is appropriate when it serves the demand it actually has, within its constraints, at the least standing complexity, and keeps a way back. Name…"
category: "Architecture & Request Pipeline"
---

# Scale-Appropriate Architecture

> Generated from `pattern-library/registry.json` — change it there and run `bun run patterns:build`.

**Kind:** principle — apply it to the work; it builds nothing and is never a step to build first

**Category:** Architecture & Request Pipeline · **Tier:** deep · **Maturity (derived):** demonstrated (health: 2 unverified-showcase) · 3/7 invariants verified, 4 partial · **Risk:** low — a review discipline and a pure model; the patterns it references carry the code

An architecture is appropriate when it serves the demand it actually has, within its constraints, at the least standing complexity, and keeps a way back. Name the demand, find what binds first by kind (performance, safety, economic, capability), remove work before adding capacity, prefer the change cheapest to reverse, and simplify on the same signals that justify expansion. Every number carries its evidence kind; offered demand is never reported as served.

**When to use:** Read before adding standing infrastructure (a host, an always-on database, a queue, a replica, a region), before moving between architecture profiles, and when a quota, a cost step or saturation appears; also when a part's demand has gone and it may be removed.

**Capabilities:** demand mix by workload class · binding constraint by kind · served, refused, degraded and unsupported demand · transition criteria read both ways · architecture fit across reference architectures

[Explore its composition, dependencies, evidence and adoption plan](/ontology/scale-appropriate-architecture)

## Avoid when

- Demand is known, small and fixed, and the simplest profile serves it: choose it and stop
- The question is one slow operation: profile it instead of reasoning about architecture
- A contract or regulation decides (residency, a recovery objective): that is a capability answered yes or no, not by modelled load

## Alternatives

- **Load testing a candidate architecture** — prefer when the architecture exists, the test environment is paid for, and a measured peak is needed rather than a modelled one

## Docs

- [docs/foundation/scale-appropriate-architecture.md](/docs/foundation/scale-appropriate-architecture) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/foundation/scale-appropriate-architecture.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/foundation/scale-appropriate-architecture.md))
- [docs/blueprint/architecture-engineering/reference-architectures.md](/docs/blueprint/architecture-engineering/reference-architectures) — The six reference architectures, strategies and transitions it reads ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/architecture-engineering/reference-architectures.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/architecture-engineering/reference-architectures.md))

## Code

- `src/lib/scalability/demand-mix.ts` — Workload classes, the demand mix, variant levers and bounds; illustrative mixes ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/scalability/demand-mix.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/scalability/demand-mix.ts))
- `src/lib/scalability/scale-evaluation.ts` — evaluateScale: one reference architecture under one demand mix, in six perspectives ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/scalability/scale-evaluation.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/scalability/scale-evaluation.ts))
- `src/lib/scalability/scale-comparison.ts` — The same mix across profiles and variants; break-even at the reader's hourly prices ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/scalability/scale-comparison.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/scalability/scale-comparison.ts))
- `src/lib/scalability/architecture-fit.ts` — architectureFits: every reference architecture under one mix, read down to a choice ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/scalability/architecture-fit.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/scalability/architecture-fit.ts))
- `src/lib/scalability/bottleneck-laboratory.ts` — The /scalability laboratory: a setting read into one evaluation, mitigations and alternatives ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/scalability/bottleneck-laboratory.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/scalability/bottleneck-laboratory.ts))
- `src/routes/[[locale=locale]]/(public)/studio/architecture/fit-at-scale.ts` — Studio's Fit at scale, drawn in the build from architectureFits ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/routes/[[locale=locale]]/(public)/studio/architecture/fit-at-scale.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/routes/[[locale=locale]]/(public)/studio/architecture/fit-at-scale.ts))
- `pattern-library/architecture-queries.ts` — explore_architecture with demand: the architecture fit for agents, both MCP transports ([GitHub](https://github.com/ApeDevil/v10r/blob/main/pattern-library/architecture-queries.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/pattern-library/architecture-queries.ts))
- `scripts/cost/infrastructure-footprint/README.md` — The smallest configuration for each capability, measured ([GitHub](https://github.com/ApeDevil/v10r/blob/main/scripts/cost/infrastructure-footprint/README.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/scripts/cost/infrastructure-footprint/README.md))
- `scripts/cost/infrastructure-footprint/APPLICATIONS.md` — The least services for four kinds of application, and what still works in an outage ([GitHub](https://github.com/ApeDevil/v10r/blob/main/scripts/cost/infrastructure-footprint/APPLICATIONS.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/scripts/cost/infrastructure-footprint/APPLICATIONS.md))

## Evidence

_What each check covers and its current result (generated ledger)._

- unit-test `src/lib/scalability/scale-evaluation.test.ts` (5 selected test groups) — verifies (passed, current) · covers served-not-offered, binding-constraint-named, evidence-on-every-number (partly), no-user-count, reversible-transitions (partly), one-model-one-price-engine (partly), bounded-local-evaluation (partly) · claims: On the six reference architectures, offered demand is split into served, refused, degraded and unsupported; v10r's background floor is named as its first binding limit; bundling, batching, an edge cache, hosts and cores move the limits in the expected direction. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/scalability/scale-evaluation.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/scalability/scale-evaluation.test.ts))
- unit-test `src/lib/scalability/scale-comparison.test.ts` (1 selected test group) — partially verifies (passed, current) · covers one-model-one-price-engine (partly) · claims: All six profiles evaluate under one mix; a break-even is found, refused or reported as never, and a profile that cannot do the work is not compared. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/scalability/scale-comparison.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/scalability/scale-comparison.test.ts))
- unit-test `src/lib/scalability/architecture-fit.test.ts` (1 selected test group) — partially verifies (passed, current) · covers one-model-one-price-engine (partly), served-not-offered (partly), reversible-transitions (partly), bounded-local-evaluation (partly) · claims: Every reference architecture is read under one demand mix in spectrum order, with served share, bottleneck, list-price month, transitions in both directions and limits no source states. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/scalability/architecture-fit.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/scalability/architecture-fit.test.ts))
- unit-test `src/lib/scalability/bottleneck-laboratory.test.ts` (1 selected test group) — partially verifies (passed, current) · covers served-not-offered (partly), bounded-local-evaluation (partly) · claims: The laboratory starts on current Velociraptor, names what binds first, tries each mitigation and compares the same mix on all six profiles. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/scalability/bottleneck-laboratory.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/scalability/bottleneck-laboratory.test.ts))
- unit-test `src/routes/[[locale=locale]]/(public)/scalability/page.test.ts` (1 selected test group) — partially verifies (passed, current) · covers evidence-on-every-number (partly), no-user-count (partly) · claims: The page draws the spectrum, the laboratory's first picture and six perspectives in the build in three languages, with current Velociraptor as the one measured reference. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/routes/[[locale=locale]]/(public)/scalability/page.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/routes/[[locale=locale]]/(public)/scalability/page.test.ts))
- unit-test `src/routes/[[locale=locale]]/(public)/studio/architecture/page.test.ts` (1 selected test group) — partially verifies (passed, current) · covers no-user-count (partly), binding-constraint-named (partly) · claims: The Studio overview draws every illustrative mix across the six reference architectures in the build, in three languages, and links the laboratory. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/routes/[[locale=locale]]/(public)/studio/architecture/page.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/routes/[[locale=locale]]/(public)/studio/architecture/page.test.ts))
- unit-test `pattern-library/architecture-queries.test.ts` (1 selected test group) — partially verifies (passed, current) · covers one-model-one-price-engine (partly), bounded-local-evaluation (partly), reversible-transitions (partly), no-user-count (partly) · claims: explore_architecture with demand serves the architecture fit to agents on both MCP transports, deterministically; counts override an example. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/pattern-library/architecture-queries.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/pattern-library/architecture-queries.test.ts))

## Proof

- [`/scalability`](/scalability) (app route, no showcase)
- [`/studio/architecture`](/studio/architecture) (app route, no showcase) — Fit at scale section of the Studio overview

## Invariants

- `served-not-offered` [verified] Demand beyond a spent or saturated resource is reported as refused, degraded or unsupported, never as served.
- `binding-constraint-named` [verified] An evaluation names the resource that binds first and, where uncertainty bands overlap, every candidate.
- `evidence-on-every-number` [partially verified] Every number carries its capacity evidence kind and uncertainty band; a result at a what-if demand is never stronger than modelled, and a missing limit stays unknown.
- `no-user-count` [verified] No result is a maximum user count or a guaranteed throughput; headroom is a factor of the configured demand.
- `reversible-transitions` [partially verified] Transition criteria are evaluated for simplifying and expanding moves alike, each with its reverse.
- `one-model-one-price-engine` [partially verified] The evaluation reads the reference architectures and prices only through the Cost-Efficient Design engine; there is no second calculator.
- `bounded-local-evaluation` [partially verified] The evaluation is deterministic and browser-local, does a fixed amount of work per call, and refuses out-of-range input instead of clamping it.

## Emulation notes

- Describe demand by workload class before choosing an architecture: reading sessions, writes, agent calls and crawler fetches load different parts, and a class a profile cannot serve is unsupported, not slow.
- Give every quota its consequence when spent (billed, cut-off, suspended, refused, degraded): a billed CDN allowance is a cost step, a suspended database is an outage for what needs it.
- A scale-to-zero database is limited by duty cycle, not load: queries spread across the day keep it awake. Here the background floor (page-view rows, telemetry) spends the free quota before any visitor; batching it to a fifth brings it under without a plan change.
- Report headroom as a multiple of the configured demand and keep uncertainty as a band; when two resources' bands overlap, name both as candidates rather than picking one.
- Price standing capacity only at prices someone states; without them say the crossover is unknown instead of drawing one.

## Relationships

**References (context only, never a step)**

- [Cost-Efficient Design](/docs/pattern-library/cost-efficient-design) — Cost is one of the four constraints; money comes only from its engine, and its seven questions put eliminating work first, as removing work comes first here.
- [Data Movement Efficiency](/docs/pattern-library/data-movement-efficiency) — Fewer bytes per session move every allowance further away than an added part: the first lever of removing work.
- [Data Computation Efficiency](/docs/pattern-library/data-computation-efficiency) — Less work per operation lowers duty cycle and CPU at once; it is removing work read for computation.
- [Architecture Engineering](/docs/pattern-library/architecture-engineering) — The reference architectures, scaling strategies and capacity transitions this discipline evaluates are architecture models in that engine.
- [Static delivery](/docs/pattern-library/static-delivery) — Removing work by placement: a page the same for every reader is a file, the profile shift that makes high traffic cheap.
- [Hierarchical cache](/docs/pattern-library/hierarchical-cache) — The cache strategy: worth it only for server work that is the same for every reader.
- [Rate limiting](/docs/pattern-library/rate-limiting) — Bounding demand nobody controls before adding capacity for it; a spent limiter store degrades rather than refuses.
- [Resilience policy](/docs/pattern-library/resilience-policy) — What a saturated or failed dependency does to callers: deadlines, retries and shedding instead of unbounded queues.
- [Bounded work coalescing](/docs/pattern-library/bounded-work-coalescing) — Expensive equal work joined and distinct work admitted within a budget, so a peak is refused instead of queued without bound.
- [Pattern MCP](/docs/pattern-library/pattern-mcp) — Agents read the same architecture fit through explore_architecture with demand, from the same model as the Studio and /scalability.

**Referenced by**

- [Resource Entitlement](/docs/pattern-library/resource-entitlement)
- [Resource-Adaptive Architecture](/docs/pattern-library/resource-adaptive-architecture)


---

_Machine-readable record: `scale-appropriate-architecture` in `pattern-library/registry.json`._
