---
title: "Persistent minimizable chatbot session"
description: "A client-side Svelte state machine keeps Vely's conversation alive across page navigation, minimizing the panel instead of closing it when the user follows a…"
category: "AI"
---

# Persistent minimizable chatbot session

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** AI · **Tier:** light · **Maturity (derived):** implemented (health: 1 unverified-showcase) · **Risk:** low — client-side state only, no external calls

A client-side Svelte state machine keeps Vely's conversation alive across page navigation, minimizing the panel instead of closing it when the user follows a link.

**When to use:** Use when a floating chat widget must survive route changes and reloads without losing the live thread.

**Capabilities:** persistent session · minimize state

[Explore its composition, dependencies, evidence and adoption plan](/docs/pattern-library/explorer?id=chatbot-session)

**Needs:** required llm-provider · conditional relational-db (when conversations are kept beyond the page; via ai-surfaces)

## Docs

- [docs/blueprint/ai/persistent-chatbot.md](/docs/blueprint/ai/persistent-chatbot) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/ai/persistent-chatbot.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/ai/persistent-chatbot.md))

## Code

- `src/lib/state/chatbot-conversation.svelte.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/state/chatbot-conversation.svelte.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/state/chatbot-conversation.svelte.ts))

## Proof

- [`/showcases/ai/chatbot`](/showcases/ai/chatbot)

## Relationships

**Builds on (must be available; the target’s own equivalent satisfies it)**

- [AI surfaces](/docs/pattern-library/ai-surfaces) — The session keeps an existing streaming chat (an AI SDK Chat) alive across navigation; without a chat surface there is nothing to keep. A target's own streaming chat satisfies it.


---

_Machine-readable record: `chatbot-session` in `pattern-library/registry.json`._
