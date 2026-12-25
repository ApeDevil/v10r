---
title: "WebMCP publication of client actions"
description: "Publishes existing client-action contracts to the browser's own agent through document.modelContext when it exists: same schema, runner, timeouts and bounded…"
category: "AI"
---

# WebMCP publication of client actions

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** AI · **Tier:** light · **Maturity (derived):** demonstrated (health: 1 unscoped · 1 unverified-showcase) · **Risk:** low — feature-detected, view-risk only

Publishes existing client-action contracts to the browser's own agent through document.modelContext when it exists: same schema, runner, timeouts and bounded results; only read and view actions; a per-minute budget; withdrawn on dispose. Progressive enhancement only.

**When to use:** Use when bounded client actions exist and external browser agents should operate the view without screen-scraping.

**Capabilities:** webmcp · browser agent tools

[Explore its composition, dependencies, evidence and adoption plan](/ontology/webmcp)

**Needs:** required llm-provider (via agent-actions, ai-surfaces, ai-tool-harness, deskbot-approval-gate, untrusted-content-boundary), relational-db (via deskbot-approval-gate, durable-step-execution)

## Avoid when

- The action changes stored data
- A page would depend on it — the API is in an origin trial
- You need the agent to work outside this open tab — site tools vanish when the page closes; publish an MCP server instead

## Alternatives

- **The declarative form attributes (toolname, tooldescription)** — prefer when the action is one plain form and its submit handler already answers the result
- **Site tools over an experience contract** — prefer when the page is public and the tools only read or move between addresses, so no consent switch is needed

## Docs

- [docs/blueprint/ai/webmcp.md](/docs/blueprint/ai/webmcp) — Decision, rules, upstream status ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/ai/webmcp.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/ai/webmcp.md))

## Code

- `src/lib/client-actions/webmcp.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/client-actions/webmcp.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/client-actions/webmcp.ts))
- `src/lib/client-actions/model-context.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/client-actions/model-context.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/client-actions/model-context.ts))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/client-actions/webmcp.test.ts` — supports claims only (passed, current; covers no invariant) · claims: A consented view action is published to a fake modelContext with its contract's JSON schema and fixed annotations, and runs through the shared client-action runner; invalid input is refused as invalid_input. A destructive action is never published whatever its description says, an action with no declared risk fails closed as unknown_risk, and nothing is published without consent. For a catalogued action the catalogue's risk wins (a page declaring a lower risk is refused as risk_conflicts_with_catalogue), and a catalogued action whose scope is not granted is refused. With no modelContext nothing is published, and dispose aborts the registration signal; a second registration is refused until the first disposes, after which late calls answer unpublished. The per-minute budget refuses the call after WEBMCP_CALLS_PER_MINUTE completed calls, a pre-cancelled call is refused without running the handler, and observed facts are withheld unless the page shares them. A name whose registration the browser rejects or throws on leaves published and can be published again; a registration aborted by dispose does not release a name a later exposure holds. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/client-actions/webmcp.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/client-actions/webmcp.test.ts))
- browser-test `tests/browser/interop-lab.spec.ts` — passed, scope not established (counts for nothing) · scope not established ([GitHub](https://github.com/ApeDevil/v10r/blob/main/tests/browser/interop-lab.spec.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/tests/browser/interop-lab.spec.ts))

## Proof

- [`/showcases/interop`](/showcases/interop) — Agentic Interoperability Lab — each section labels itself live, fixture or recorded

## Relationships

**Builds on (must be available; the target’s own equivalent satisfies it)**

- [Agent actions](/docs/pattern-library/agent-actions) — It publishes the existing client-action contracts; it has no actions of its own.

**Part of**

- [Agentic architecture](/docs/pattern-library/agentic-architecture) (optional)

**Referenced by**

- [Portable interactive experience](/docs/pattern-library/portable-experience)


---

_Machine-readable record: `webmcp` in `pattern-library/registry.json`._
