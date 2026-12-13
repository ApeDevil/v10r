---
title: "AI daily token budget"
description: "A per-user daily token cap that prevents a single authenticated user from exhausting AI quota through cost-amplification abuse. A shared key-value store…"
category: "Anti-Abuse"
---

# AI daily token budget

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** Anti-Abuse · **Tier:** light · **Maturity (derived):** implemented (health: 1 unverified-showcase) · **Risk:** medium — governs AI cost exposure; misconfiguration can allow spend amplification

A per-user daily token cap that prevents a single authenticated user from exhausting AI quota through cost-amplification abuse. A shared key-value store (Redis) sums a user's charges across instances; every charge is also counted in process memory, which gates alone when the store is unavailable and bounds spend per instance only.

**When to use:** Apply it to any AI-backed feature where per-user spend must be bounded before a request is served.

**Capabilities:** token budget · cost control

[Explore its composition, dependencies, evidence and adoption plan](/ontology/ai-token-budget)

**Needs:** required llm-provider · conditional key-value-store (when more than one instance serves and the daily cap must hold per user globally: only the shared store sums a user's charges across instances; the in-process count bounds them per instance, so a user spread over N instances can spend up to N × the cap)

## Docs

- [docs/blueprint/abuse/ai-budget.md](/docs/blueprint/abuse/ai-budget) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/abuse/ai-budget.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/abuse/ai-budget.md))

## Code

- `src/lib/server/ai/budget.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/budget.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/budget.ts))

## Proof

- [`/showcases/abuse/ai-budget`](/showcases/abuse/ai-budget)

## Relationships

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.

**Referenced by**

- [Resource Entitlement](/docs/pattern-library/resource-entitlement)
- [Resource-Adaptive Architecture](/docs/pattern-library/resource-adaptive-architecture)


---

_Machine-readable record: `ai-token-budget` in `pattern-library/registry.json`._
