---
title: "Passkeys"
description: "WebAuthn passkeys as a phishing-resistant first-factor sign-in credential on the passwordless session layer, with every passkey change recorded through one…"
category: "Identity & Access"
---

# Passkeys

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** Identity & Access · **Tier:** light · **Maturity (derived):** demonstrated (health: 1 unverified-showcase) · **Risk:** medium — security-critical first-factor credential

WebAuthn passkeys as a phishing-resistant first-factor sign-in credential on the passwordless session layer, with every passkey change recorded through one factor-change chokepoint that notifies the account owner.

**When to use:** Use passkeys to offer phishing-resistant sign-in (platform authenticators or security keys) beside or instead of email links.

**Capabilities:** passkeys · phishing-resistant sign-in

[Explore its composition, dependencies, evidence and adoption plan](/ontology/passkeys)

**Needs:** required email-delivery (via passwordless-auth), relational-db

## Avoid when

- A passkey sign-in must count as two factors: user verification is requested, not required
- The app is served from changing domains: a passkey works only for the domain it was registered on

## Docs

- [docs/blueprint/auth.md](/docs/blueprint/auth) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/auth.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/auth.md))

## Code

- `src/lib/server/auth/index.ts` — passkey plugin and the factor-change hooks ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/auth/index.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/auth/index.ts))
- `src/lib/server/auth/factor-changes.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/auth/factor-changes.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/auth/factor-changes.ts))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- db-test `src/lib/server/auth/step-up-gate.pglite.test.ts` (1 selected test group) — supports claims only (passed, current; covers no invariant) · claims: Registering a further passkey without a fresh second-factor proof is refused; the first registration is not gated. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/auth/step-up-gate.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/auth/step-up-gate.pglite.test.ts))
- unit-test `src/lib/server/auth/factor-changes.test.ts` — supports claims only (passed, current; covers no invariant) · claims: A factor change writes an audit row and emails the owner for notify-worthy actions; a failed email or session revocation does not lose the audit row. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/auth/factor-changes.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/auth/factor-changes.test.ts))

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
