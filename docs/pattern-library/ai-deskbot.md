---
title: "Deskbot"
description: "An agentic AI surface embedded in the desk workspace calls desk-mutating tools, with writes routed through the harness's proposal-and-approval gate."
category: "AI"
---

# Deskbot

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** AI · **Tier:** light · **Maturity (derived):** demonstrated (health: 1 unverified-showcase) · **Risk:** high — a model proposes changes to the user’s files; only the approval gate stands between them

An agentic AI surface embedded in the desk workspace calls desk-mutating tools, with writes routed through the harness's proposal-and-approval gate.

**When to use:** Use when an AI assistant needs to act on a workspace's files and panels, not just answer read-only questions.

**Capabilities:** agentic ai · desk tool calling

[Explore its composition, dependencies, evidence and adoption plan](/ontology/ai-deskbot)

**Needs:** required llm-provider, relational-db

## Avoid when

- The assistant only answers questions: a read-only chatbot needs no scopes, proposals or undo

## Alternatives

- **Expose the same operations as an external agent’s tools (MCP) behind the same approval gate** — prefer when users already work in another assistant and do not need live workspace awareness

## Docs

- [docs/blueprint/ai/desk-integration.md](/docs/blueprint/ai/desk-integration) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/ai/desk-integration.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/ai/desk-integration.md))

## Code

- `src/lib/server/ai/deskbot-retrieval.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/deskbot-retrieval.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/deskbot-retrieval.ts))
- `src/lib/server/ai/profile/deskbot.ts` — What the deskbot is: identity, capabilities, step budget ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/profile/deskbot.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/profile/deskbot.ts))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/server/ai/chat-orchestrator.test.ts` (1 selected test group) — supports claims only (passed, current; covers no invariant) · claims: With a fake provider, a desk turn opens one message, writes the proposal card from a gated request, rotates a 429 before content, and stops at the approval. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/chat-orchestrator.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/chat-orchestrator.test.ts))
- unit-test `src/lib/server/ai/deskbot-retrieval.test.ts` — supports claims only (passed, current; covers no invariant) · claims: Retrieval asks for the user’s desk corpus only, and a re-ingest keeps the previous copy until the new one exists. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/deskbot-retrieval.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/deskbot-retrieval.test.ts))

## Proof

- [`/showcases/desk`](/showcases/desk)

## Relationships

**Builds on (must be available; the target’s own equivalent satisfies it)**

- [Deskbot approval gate](/docs/pattern-library/deskbot-approval-gate) — Every write the deskbot asks for becomes a proposal a person approves; any human approval gate satisfies it.

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.

**Built on by**

- [AI desk effects](/docs/pattern-library/desk-ai-effects)


---

_Machine-readable record: `ai-deskbot` in `pattern-library/registry.json`._
