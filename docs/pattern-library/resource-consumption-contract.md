---
title: "Resource-consumption contract"
description: "A claim about what an operation costs (\"this page runs no function\", \"this route renders at most 60 times a minute\") is a typed declaration next to the code…"
category: "Architecture & Request Pipeline"
---

# Resource-consumption contract

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** Architecture & Request Pipeline · **Tier:** light · **Maturity (derived):** implemented · **Risk:** low — documentation of an existing practice

A claim about what an operation costs ("this page runs no function", "this route renders at most 60 times a minute") is a typed declaration next to the code with a gate that holds it equal to the code or the build. No contract framework: one declaration and one gate per kind of claim.

**When to use:** Use when a cost property matters enough that its silent loss would be a bill: invocations per page, renders per minute, calls per request, bytes per visitor.

**Capabilities:** declared cost properties · cost regression gates

[Explore its composition, dependencies, evidence and adoption plan](/ontology/resource-consumption-contract)

## Avoid when

- No test can hold the declaration true — then it is documentation, and belongs in a doc

## Alternatives

- **Cost metadata on every operation** — prefer when never by default: metadata no gate reads drifts silently

## Docs

- [docs/foundation/cost-efficient-design.md](/docs/foundation/cost-efficient-design) — The table of contracts and their gates ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/foundation/cost-efficient-design.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/foundation/cost-efficient-design.md))

## Code

- `src/lib/server/http/static-delivery.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/http/static-delivery.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/http/static-delivery.ts))
- `src/lib/server/http/crawlable-address.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/http/crawlable-address.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/http/crawlable-address.ts))
- `src/lib/server/perf/budgets.json` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/perf/budgets.json) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/perf/budgets.json))

## Relationships

**References (context only, never a step)**

- [Static delivery](/docs/pattern-library/static-delivery) — Its declarations are contracts of this kind.
- [Bounded address space](/docs/pattern-library/bounded-address-space) — CRAWLABLE_QUERY is a contract of this kind.
- [Performance budget and ratchet](/docs/pattern-library/performance-budget-ratchet) — Ceilings on the built output are the contract for bytes per visitor.
- [Query budget and N+1 proof](/docs/pattern-library/query-budget) — Round trips per operation, measured over two data sizes.
- [Cost-Efficient Design](/docs/pattern-library/cost-efficient-design) — Verification, the last of its seven questions.

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.

**Referenced by**

- [Cost-Efficient Design](/docs/pattern-library/cost-efficient-design)


---

_Machine-readable record: `resource-consumption-contract` in `pattern-library/registry.json`._
