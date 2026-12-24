---
title: "Chatbot site awareness"
description: "Server-resolved page context is injected as a passive block into the chatbot's prompt so deictic questions like \"how does this work?\" resolve to the page the…"
category: "AI"
---

# Chatbot site awareness

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** AI · **Tier:** light · **Maturity (derived):** demonstrated · **Risk:** low — the client sends a route id that is only a lookup key; an unknown, private or dynamic route adds nothing

Server-resolved page context is injected as a passive block into the chatbot's prompt so deictic questions like "how does this work?" resolve to the page the user is viewing.

**When to use:** Use when a floating assistant needs to ground answers in whatever public page the user currently has open.

**Capabilities:** page context · deixis grounding

[Explore its composition, dependencies, evidence and adoption plan](/ontology/chatbot-site-awareness)

**Needs:** required llm-provider

## Avoid when

- The page shows private data: a route label is safe to send, page content is not

## Alternatives

- **Send the selected text or DOM of the page** — prefer when the content is public, the user chose it explicitly, and it enters the prompt as untrusted content

## Docs

- [docs/blueprint/ai/site-awareness.md](/docs/blueprint/ai/site-awareness) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/ai/site-awareness.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/ai/site-awareness.md))

## Code

- `src/lib/server/search/page-context.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/search/page-context.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/search/page-context.ts))
- `src/lib/server/ai/capabilities/site-awareness.ts` — The prompt block, the deictic rule and the page-seeded query ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/capabilities/site-awareness.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/capabilities/site-awareness.ts))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/server/ai/capabilities/site-awareness.test.ts` — supports claims only (passed, current; covers no invariant) · claims: A private, dynamic, invented or empty route resolves to nothing, and a title cannot close the prompt block. A public catalog route resolves to the server’s own description; a deictic question seeds retrieval with the page and a self-contained one does not. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/ai/capabilities/site-awareness.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/ai/capabilities/site-awareness.test.ts))

## Relationships

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.


---

_Machine-readable record: `chatbot-site-awareness` in `pattern-library/registry.json`._
