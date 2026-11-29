---
title: "Chatbot site awareness"
description: "Server-resolved page context is injected as a passive block into the chatbot's prompt so deictic questions like \"how does this work?\" resolve to the page the…"
category: "AI"
---

# Chatbot site awareness

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** AI · **Tier:** light · **Maturity (derived):** implemented · **Risk:** medium — external LLM providers with quota limits

Server-resolved page context is injected as a passive block into the chatbot's prompt so deictic questions like "how does this work?" resolve to the page the user is viewing.

**When to use:** Use when a floating assistant needs to ground answers in whatever public page the user currently has open.

**Capabilities:** page context · deixis grounding

[Explore its composition, dependencies, evidence and adoption plan](/docs/pattern-library/explorer?id=chatbot-site-awareness)

**Needs:** required llm-provider

## Docs

- [docs/blueprint/ai/site-awareness.md](/docs/blueprint/ai/site-awareness) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/ai/site-awareness.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/ai/site-awareness.md))

## Code

- `src/lib/server/search/page-context.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/search/page-context.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/search/page-context.ts))

## Relationships

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.


---

_Machine-readable record: `chatbot-site-awareness` in `pattern-library/registry.json`._
