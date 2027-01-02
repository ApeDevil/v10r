---
title: "AI daily token budget"
description: "A daily limit on AI use, for each person and for the whole site."
category: "Anti-Abuse"
---

# AI daily token budget

> Generated from `pattern-library/registry.json` — change it there and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation._

**Kind:** pattern — build it in the target project

**Category:** Anti-Abuse · **Tier:** light · **Maturity (derived):** demonstrated (health: 1 unverified-showcase) · **Risk:** medium — governs AI cost exposure; misconfiguration can allow spend amplification

A per-user daily token cap, under a site-wide one, that prevents a single authenticated user from exhausting AI quota through cost-amplification abuse. A shared key-value store (Redis) sums a user's charges across instances; every charge is also counted in process memory, which gates alone when the store is unavailable: optional work is then refused, and required work is bounded per instance only.

**When to use:** Apply it to any AI-backed feature where per-user spend must be bounded before a request is served.

**Capabilities:** token budget · cost control

[Explore its composition, dependencies, evidence and adoption plan](/ontology/ai-token-budget)

**Needs:** required llm-provider · conditional key-value-store (when more than one instance serves and the daily cap must hold per user globally: only the shared store sums a user's charges across instances; the in-process count bounds them per instance, so a user spread over N instances can spend up to N × the cap)

## Docs

- [docs/blueprint/abuse/ai-budget.md](/docs/blueprint/abuse/ai-budget) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/abuse/ai-budget.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/abuse/ai-budget.md))

## Code

- `src/lib/server/ai/budget.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/budget.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/budget.ts))
- `src/lib/server/http/allowance-ledger.ts` — Charges all bounds in one script, or none ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/http/allowance-ledger.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/http/allowance-ledger.ts))

## Evidence

_What each check covers and its current result (generated ledger)._

- unit-test `src/lib/server/ai/budget.test.ts` (4 selected test groups) — supports claims only (passed, current; covers no invariant) · claims: Tokens are reserved before the call and settled to actual usage; parallel reservations pass only up to the cap. A site-wide cap bounds all accounts together. When Redis fails, optional work is refused and required work runs up to a per-instance outage allowance. Spend during an outage is added to the shared totals once, before anything is admitted after recovery. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/budget.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/budget.test.ts))
- unit-test `src/lib/server/ai/metered-calls.gate.test.ts` (1 selected test group) — supports claims only (passed, current; covers no invariant) · claims: Every model call site found by the source scan is listed and shows how it is paid for; an unlisted one fails the gate. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/metered-calls.gate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/metered-calls.gate.test.ts))

## Proof

- [`/showcases/abuse/ai-budget`](/showcases/abuse/ai-budget)

## Relationships

**Applies (principles to review the work against)**

- [Secure by Design](/docs/pattern-library/secure-by-design) — Records that add a connection, a secret, an endpoint or stored personal data answer its seven questions in order, and write down an answer that does not hold.

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs).

**Referenced by**

- [Resource Entitlement](/docs/pattern-library/resource-entitlement)
- [Resource-Adaptive Architecture](/docs/pattern-library/resource-adaptive-architecture)
- [Consented remote run](/docs/pattern-library/consented-remote-run)


---

_Machine-readable record: `ai-token-budget` in `pattern-library/registry.json`._
