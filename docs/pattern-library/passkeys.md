---
title: "Passkeys"
description: "WebAuthn passkeys as a phishing-resistant first-factor sign-in credential on the passwordless session layer, with every passkey change recorded through one…"
category: "Identity & Access"
---

# Passkeys

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** Identity & Access · **Tier:** light · **Maturity (derived):** implemented (health: 1 unverified-showcase) · **Risk:** medium — security-critical first-factor credential

WebAuthn passkeys as a phishing-resistant first-factor sign-in credential on the passwordless session layer, with every passkey change recorded through one factor-change chokepoint that notifies the account owner.

**When to use:** Use passkeys to offer phishing-resistant sign-in (platform authenticators or security keys) beside or instead of email links.

**Capabilities:** passkeys · phishing-resistant sign-in

[Explore its composition, dependencies, evidence and adoption plan](/docs/pattern-library/explorer?id=passkeys)

**Needs:** required email-delivery (via passwordless-auth), relational-db

## Docs

- [docs/blueprint/auth.md](/docs/blueprint/auth) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/auth.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/auth.md))

## Code

- `src/lib/server/auth/index.ts` — passkey plugin and the factor-change hooks ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/auth/index.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/auth/index.ts))
- `src/lib/server/auth/factor-changes.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/auth/factor-changes.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/auth/factor-changes.ts))

## Proof

- [`/account/security`](/account/security) (app route, no showcase)

## Relationships

**Builds on (must be available; the target’s own equivalent satisfies it)**

- [Passwordless auth](/docs/pattern-library/passwordless-auth) — Passkeys are another first-factor credential on the same session layer.

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.

**Referenced by**

- [Step-up verification](/docs/pattern-library/step-up-verification)


---

_Machine-readable record: `passkeys` in `pattern-library/registry.json`._
