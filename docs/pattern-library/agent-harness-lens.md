---
title: "Agent-harness audit lens"
description: "A conceptual audit lens (not a module) names which slice — loop, context, policy, or tools — owns each agent-harness primitive such as compaction, step caps…"
category: "AI"
---

# Agent-harness audit lens

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** principle — apply it to the work; it builds nothing and is never a step to build first

**Category:** AI · **Tier:** light · **Maturity (derived):** demonstrated · **Risk:** medium — governs the agent loop that drives external LLM providers

A conceptual audit lens (not a module) names which slice — loop, context, policy, or tools — owns each agent-harness primitive such as compaction, step caps, and approval gating.

**When to use:** Use when auditing whether an LLM-agent product has the harness primitives it needs and where each one is implemented.

**Capabilities:** harness audit · agent loop

[Explore its composition, dependencies, evidence and adoption plan](/docs/pattern-library/explorer?id=agent-harness-lens)

## Docs

- [docs/blueprint/ai/harness-lens.md](/docs/blueprint/ai/harness-lens) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/ai/harness-lens.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/ai/harness-lens.md))

## Code

- `src/lib/server/ai/loop/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/server/ai/loop) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/server/ai/loop))
- `src/lib/server/ai/policy/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/server/ai/policy) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/server/ai/policy))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/server/ai/loop/compact.test.ts` — supports claims only (passed, current; covers no invariant) · claims: Oversized tool results are replaced inside a compaction context by a ref projection with a bounded summary, and resolveRef returns the stored full value. Compaction is a no-op outside a context and under budget, refs are scoped to their top-level run (nested runs reuse the outer one), and the message walker compacts only oversized tool-result parts. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/loop/compact.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/loop/compact.test.ts))
- unit-test `src/lib/server/ai/policy/governor.test.ts` — supports claims only (passed, current; covers no invariant) · claims: requiresApproval is true for write and destructive and false for read and create. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/policy/governor.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/policy/governor.test.ts))

## Relationships

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.


---

_Machine-readable record: `agent-harness-lens` in `pattern-library/registry.json`._
