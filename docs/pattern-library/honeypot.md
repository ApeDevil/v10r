---
title: "Honeypot"
description: "A no-interaction bot check combining a hidden form field bots tend to fill with a minimum elapsed-time threshold between render and submit."
category: "Anti-Abuse"
---

# Honeypot

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** Anti-Abuse · **Tier:** light · **Maturity (derived):** implemented (health: 2 unverified-showcase) · **Risk:** medium — abuse-prevention layer; bypass reduces spam defense

A no-interaction bot check combining a hidden form field bots tend to fill with a minimum elapsed-time threshold between render and submit.

**When to use:** Use on forms where adding a visible captcha would hurt conversion but basic bot filtering is still needed.

**Capabilities:** hidden field trap · fill-time check · spam protection

[Explore its composition, dependencies, evidence and adoption plan](/docs/pattern-library/explorer?id=honeypot)

**Needs:** v10r's implementation uses relational-db

## Docs

- [docs/blueprint/abuse/honeypot.md](/docs/blueprint/abuse/honeypot) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/abuse/honeypot.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/abuse/honeypot.md))

## Code

- `src/lib/server/abuse/honeypot.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/abuse/honeypot.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/abuse/honeypot.ts))
- `src/lib/server/feedback/` — Feedback capture — A user feedback capture form protected by the honeypot bot-detection pattern to keep submissions spam-free. Use when adding a lightweight feedback channel that needs basic spam protection without a full captcha. ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/server/feedback) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/server/feedback))

## Proof

- [`/showcases/abuse/honeypot`](/showcases/abuse/honeypot)
- [`/feedback`](/feedback) (app route, no showcase) — Feedback capture

## Relationships

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.

**Referenced by**

- [Bot decision & abuse audit](/docs/pattern-library/bot-decision-audit)


---

_Machine-readable record: `honeypot` in `pattern-library/registry.json`._
