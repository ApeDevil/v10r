---
title: "AG-UI endpoint over the turn stream"
description: "Serves an existing AI SDK agent to AG-UI clients without a second runtime: RunAgentInput is validated by the official schemas and mapped onto the surface's…"
category: "AI"
---

# AG-UI endpoint over the turn stream

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** AI · **Tier:** light · **Maturity (derived):** demonstrated (health: 1 unscoped · 1 unverified-showcase) · **Risk:** medium — an authenticated, mutating surface behind the AI guard; deny-by-default export

Serves an existing AI SDK agent to AG-UI clients without a second runtime: RunAgentInput is validated by the official schemas and mapped onto the surface's own request, the same orchestrator turn runs, and its stream is projected to AG-UI events under a deny-by-default export policy. Client actions are AG-UI frontend tools; server tool results replay only under a server-issued ticket; state and resume are refused, approvals stay on the approve route.

**When to use:** Use when an AG-UI frontend must talk to an existing AI SDK agent.

**Capabilities:** ag-ui · agent frontend events

[Explore its composition, dependencies, evidence and adoption plan](/ontology/ag-ui-endpoint)

**Needs:** required llm-provider, relational-db (via deskbot-approval-gate, durable-step-execution)

## Avoid when

- Your only client is your own — keep the AI SDK stream
- The frontend must decide approvals, resume interrupts or own agent state over AG-UI — this endpoint refuses all three

## Alternatives

- **An AG-UI-native agent framework or @ag-ui middleware** — prefer when no agent exists yet, or its runtime already emits AG-UI events

## Docs

- [docs/blueprint/ai/agent-user-interaction.md](/docs/blueprint/ai/agent-user-interaction) — Endpoint contract, run-input refusals, semantics table, export policy, verification ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/ai/agent-user-interaction.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/ai/agent-user-interaction.md))

## Code

- `src/lib/server/ai/ag-ui/ui-stream-to-ag-ui.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/ag-ui/ui-stream-to-ag-ui.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/ag-ui/ui-stream-to-ag-ui.ts))
- `src/lib/server/ai/ag-ui/run-input.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/ag-ui/run-input.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/ag-ui/run-input.ts))
- `src/lib/server/ai/ag-ui/serve-run.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/ag-ui/serve-run.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/ag-ui/serve-run.ts))
- `src/lib/server/ai/ag-ui/tool-result-ticket.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/ag-ui/tool-result-ticket.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/ag-ui/tool-result-ticket.ts))
- `src/routes/api/ai/ag-ui/deskbot/+server.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/routes/api/ai/ag-ui/deskbot/+server.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/routes/api/ai/ag-ui/deskbot/+server.ts))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/server/ai/ag-ui/ui-stream-to-ag-ui.test.ts` — supports claims only (passed, current; covers no invariant) · claims: Every projected event passes the official @ag-ui/core EventSchema under both the open and the default export policy, and the schema rejects invented events. The run is framed RUN_STARTED ... RUN_FINISHED, tool arguments stream once, a client action becomes START/ARGS/END with no result, abort becomes RUN_ERROR and later chunks are dropped and counted, and tool results are bounded. The default policy omits reasoning, tool arguments and results, the turn trace and unlisted data parts, and reports errors as a generic run_failed with no internal error text. The projected order passes @ag-ui/client verifyEvents for a whole turn and for a tool call whose input the SDK refused, streamed or whole; the refusal text is withheld. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/ag-ui/ui-stream-to-ag-ui.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/ag-ui/ui-stream-to-ag-ui.test.ts))
- unit-test `src/lib/server/ai/ag-ui/serve-run.test.ts` — supports claims only (passed, current; covers no invariant) · claims: A pre-stream refusal Response passes through unchanged; a streamed run adds v10r.thread and v10r.proposal CUSTOM events without the proposal goal and stays schema-valid. Each tool result carries a ticket that checks valid for its user and invalid for another user. A cancelled turn ends RUN_ERROR cancelled, a truncated stream is closed with RUN_ERROR, and cancelling the AG-UI body cancels the source body. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/ag-ui/serve-run.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/ag-ui/serve-run.test.ts))
- unit-test `src/routes/api/ai/ag-ui/deskbot/server.test.ts` — supports claims only (passed, current; covers no invariant) · claims: Text, server-tool, client-action and failure runs produce the exact event order, verified again by @ag-ui/client verifyEvents, with server tool results withheld and no trace or provider text. A forged or client-altered server tool result is refused 422 tool_result_refused (the forged one before any model call), and forged approvals, state and resume are refused at the approval boundary. Only declared surface client actions are taken from RunAgentInput.tools, and an anonymous caller gets 401 before the body is read on a CSRF-checked route. A client abort aborts the model call and ends the run RUN_ERROR cancelled. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/routes/api/ai/ag-ui/deskbot/server.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/routes/api/ai/ag-ui/deskbot/server.test.ts))
- browser-test `tests/browser/interop-lab.spec.ts` — passed, scope not established (counts for nothing) · scope not established ([GitHub](https://github.com/ApeDevil/v10r/blob/main/tests/browser/interop-lab.spec.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/tests/browser/interop-lab.spec.ts))

## Proof

- [`/showcases/interop`](/showcases/interop) — Agentic Interoperability Lab — each section labels itself live, fixture or recorded

## Relationships

**Builds on (must be available; the target’s own equivalent satisfies it)**

- [Agent actions](/docs/pattern-library/agent-actions) — AG-UI frontend tools are the existing client actions.

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.

**Part of**

- [Agentic architecture](/docs/pattern-library/agentic-architecture) (conditional)


---

_Machine-readable record: `ag-ui-endpoint` in `pattern-library/registry.json`._
