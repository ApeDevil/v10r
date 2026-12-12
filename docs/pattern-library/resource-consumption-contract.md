---
title: "Resource-consumption contract"
description: "A claim about what an operation costs (\"this page runs no function\", \"this route renders at most 60 times a minute\") is a typed declaration next to the code…"
category: "Architecture & Request Pipeline"
---

# Resource-consumption contract

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

**Kind:** pattern — build it in the target project

**Category:** Architecture & Request Pipeline · **Tier:** deep · **Maturity (derived):** demonstrated · 1/2 invariants verified, 1 partial · **Risk:** low — declarations and gates; the accounting reports, it never deletes

A claim about what an operation costs ("this page runs no function", "this route renders at most 60 times a minute") is a typed declaration next to the code with a gate that holds it equal to the code or the build; and every meaningful resource area is accounted by construction: its unit, owner, trigger, evidence source and coverage, its bound and who may reclaim it. Unknown is not zero, units are not summed, a configured allowance is not consumption. No contract or accounting framework: one declaration and one gate per kind of claim.

**When to use:** Use when a cost property matters enough that its silent loss would be a bill or a full disk: invocations per page, renders per minute, calls per request, bytes per visitor, workers per job, derived storage that grows with use.

**Capabilities:** declared cost properties · cost regression gates · resource accounting · unknown kept apart from zero

[Explore its composition, dependencies, evidence and adoption plan](/ontology/resource-consumption-contract)

## Avoid when

- No test can hold the declaration true — then it is documentation, and belongs in a doc
- A provider's billing export already answers the question exactly: reconcile against it instead of re-deriving it

## Alternatives

- **Cost metadata on every operation** — prefer when never by default: metadata no gate reads drifts silently
- **A provider-specific ledger** — prefer when the question is what one provider billed, not what the design consumes

## Docs

- [docs/foundation/cost-efficient-design.md](/docs/foundation/cost-efficient-design) — The table of contracts and their gates ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/foundation/cost-efficient-design.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/foundation/cost-efficient-design.md))
- [docs/foundation/cost-efficient-design.md#accounting-a-resource-area](/docs/foundation/cost-efficient-design) — The fields of an accounted resource area ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/foundation/cost-efficient-design.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/foundation/cost-efficient-design.md))

## Code

- `src/lib/server/http/static-delivery.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/http/static-delivery.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/http/static-delivery.ts))
- `src/lib/server/http/crawlable-address.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/http/crawlable-address.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/http/crawlable-address.ts))
- `src/lib/server/perf/budgets.json` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/perf/budgets.json) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/perf/budgets.json))
- `src/lib/ced/workload-cost.ts` — One line per resource unit; money null where nothing is billed ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/ced/workload-cost.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/ced/workload-cost.ts))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/ced/workload-cost.test.ts` (1 selected test group) — verifies (passed, current) · covers unknown-not-zero (partly), units-kept-apart ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/ced/workload-cost.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/ced/workload-cost.test.ts))

## Invariants

- `unknown-not-zero` [partially verified] A resource with no measurement or no price is reported as unknown, never as zero; a total over the known lines says it covers only them, so a partial total is a lower bound.
- `units-kept-apart` [verified] Each resource is accounted in its own unit on its own line and never summed with or converted into another; money is derived last, and only for a resource that is billed.

## Emulation notes

- Declare each resource area with its identity, unit, owner or scope, trigger, evidence source, measurement coverage, bound or admission, and who may remove it. A simple project needs a short list and one gate, not a framework.
- Report what kind each figure is: configured, documented, measured, estimated, partial or unknown. A configured allowance is neither measured consumption nor a provider's billing cap.
- Derived caches and build outputs are resource areas too: declare and report them with their owner and removal authority, and reclaim by an explicit policy, never by default deletion.

## Relationships

**References (context only, never a step)**

- [Static delivery](/docs/pattern-library/static-delivery) — Its declarations are contracts of this kind.
- [Bounded address space](/docs/pattern-library/bounded-address-space) — CRAWLABLE_QUERY is a contract of this kind.
- [Performance budget and ratchet](/docs/pattern-library/performance-budget-ratchet) — Ceilings on the built output are the contract for bytes per visitor.
- [Query budget and N+1 proof](/docs/pattern-library/query-budget) — Round trips per operation, measured over two data sizes.
- [Cost-Efficient Design](/docs/pattern-library/cost-efficient-design) — Verification, the last of its seven questions.
- [Data retention policy & purge jobs](/docs/pattern-library/data-retention) — Removal of what an accounted area holds is a retention policy with an owner, not a side effect of accounting.
- [Evidence status dimensions](/docs/pattern-library/evidence-status-dimensions) — Measured, estimated, partial and unknown are separate dimensions of a reading, never one score.
- [Cost & usage monitoring](/docs/pattern-library/ai-cost-monitoring) — A metered resource whose provider reports usage; the account here keeps the estimate when usage is unknown.

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.

**Referenced by**

- [Data Movement Efficiency](/docs/pattern-library/data-movement-efficiency)
- [Resource Entitlement](/docs/pattern-library/resource-entitlement)
- [Cost-Efficient Design](/docs/pattern-library/cost-efficient-design)


---

_Machine-readable record: `resource-consumption-contract` in `pattern-library/registry.json`._
