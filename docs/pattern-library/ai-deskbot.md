---
title: "Deskbot"
description: "An agentic AI surface embedded in the desk workspace calls desk-mutating tools, with writes routed through the harness's proposal-and-approval gate."
category: "AI"
---

# Deskbot

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** AI · **Tier:** light · **Maturity (derived):** implemented (health: 1 unverified-showcase) · **Risk:** medium — external LLM providers with quota limits

An agentic AI surface embedded in the desk workspace calls desk-mutating tools, with writes routed through the harness's proposal-and-approval gate.

**When to use:** Use when an AI assistant needs to act on a workspace's files and panels, not just answer read-only questions.

**Capabilities:** agentic ai · desk tool calling

[Explore its composition, dependencies, evidence and adoption plan](/docs/pattern-library/explorer?id=ai-deskbot)

**Needs:** required llm-provider, relational-db

## Docs

- [docs/blueprint/ai/desk-integration.md](/docs/blueprint/ai/desk-integration) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/ai/desk-integration.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/ai/desk-integration.md))

## Code

- `src/lib/server/ai/deskbot-retrieval.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/deskbot-retrieval.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/deskbot-retrieval.ts))

## Proof

- [`/showcases/desk`](/showcases/desk)

## Relationships

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.

**Built on by**

- [AI desk effects](/docs/pattern-library/desk-ai-effects)


---

_Machine-readable record: `ai-deskbot` in `pattern-library/registry.json`._
