---
title: "Turn trace as OpenTelemetry GenAI spans"
description: "Projects a recorded turn trace onto invoke_agent, chat and execute_tool spans with GenAI semantic-convention names, v10r facts under v10r.*, and no content by…"
category: "AI"
---

# Turn trace as OpenTelemetry GenAI spans

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** AI · **Tier:** light · **Maturity (derived):** demonstrated (health: 1 unscoped · 1 unverified-showcase) · **Risk:** low — pure projection

Projects a recorded turn trace onto invoke_agent, chat and execute_tool spans with GenAI semantic-convention names, v10r facts under v10r.*, and no content by construction — a lossy, exporter-neutral export beside the audit-grade trace.

**When to use:** Use when an OpenTelemetry backend should read agent turns without a second tracer.

**Capabilities:** opentelemetry genai · agent telemetry

[Explore its composition, dependencies, evidence and adoption plan](/ontology/agent-observability)

**Needs:** required llm-provider (via ai-surfaces, ai-tool-harness), relational-db (via turn-trace)

## Avoid when

- No telemetry backend exists — the trace and admin pages already answer the questions
- You need live, nested spans that join the HTTP or database trace — this projects a finished turn from its record

## Alternatives

- **The AI SDK's OpenTelemetry integration (@ai-sdk/otel) with an exporter** — prefer when no turn record exists, or spans must be emitted while the turn runs; check its content-capture settings first

## Docs

- [docs/blueprint/ai/agent-observability.md](/docs/blueprint/ai/agent-observability) — Span mapping and the three records ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/ai/agent-observability.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/ai/agent-observability.md))

## Code

- `src/lib/server/ai/trace/gen-ai-spans.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/trace/gen-ai-spans.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/trace/gen-ai-spans.ts))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/server/ai/trace/gen-ai-spans.test.ts` — supports claims only (passed, current; covers no invariant) · claims: A turn trace projects to one invoke_agent root with one chat span per model call and one execute_tool span per execution, using the GenAI semantic-convention names and summed usage. No block text, tool input or tool output, nor gen_ai.input/output.messages, appears in the serialized spans of two fixtures. Non-convention facts are namespaced v10r., an awaiting-decision turn is status unset, and an external call carries its correlation ids but not a null contextId. Every span carries the conversation id when there is one, tool spans carry the agent name, and no span claims gen_ai.agent.id. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/trace/gen-ai-spans.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/trace/gen-ai-spans.test.ts))
- browser-test `tests/browser/interop-lab.spec.ts` — passed, scope not established (counts for nothing) · scope not established ([GitHub](https://github.com/ApeDevil/v10r/blob/main/tests/browser/interop-lab.spec.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/tests/browser/interop-lab.spec.ts))

## Proof

- [`/showcases/interop`](/showcases/interop) — Agentic Interoperability Lab — each section labels itself live, fixture or recorded

## Relationships

**Builds on (must be available; the target’s own equivalent satisfies it)**

- [Turn trace and turn graph](/docs/pattern-library/turn-trace) — It projects a recorded turn trace onto spans; without the trace there is nothing to export.

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.

**Part of**

- [Agentic architecture](/docs/pattern-library/agentic-architecture) (optional)


---

_Machine-readable record: `agent-observability` in `pattern-library/registry.json`._
