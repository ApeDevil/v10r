---
title: "Passkeys"
description: "Sign-in with a fingerprint, a face or the device PIN."
category: "Identity & Access"
---

# Passkeys

> Generated from `pattern-library/registry.json` — change it there and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation._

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

_What each check covers and its current result (generated ledger)._

- db-test `src/lib/server/auth/ways-in.pglite.test.ts` (2 selected test groups) — supports claims only (passed, current; covers no invariant) · claims: Registering a passkey needs a recent sign-in on that session, not by email once a passkey or provider exists. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/auth/ways-in.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/auth/ways-in.pglite.test.ts))
- unit-test `src/lib/server/auth/factor-changes.test.ts` — supports claims only (passed, current; covers no invariant) · claims: A factor change writes an audit row and sends the owner a security notice for notify-worthy actions; a failed notice or session revocation does not lose the audit row. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/auth/factor-changes.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/auth/factor-changes.test.ts))

## Proof

- `/account/security` (app route, outside the showcase catalog)

## Relationships

**Builds on (must be available; the target’s own equivalent satisfies it)**

- [Passwordless auth](/docs/pattern-library/passwordless-auth) — Passkeys are another first-factor credential on the same session layer.

**Applies (principles to review the work against)**

- [Secure by Design](/docs/pattern-library/secure-by-design) — Records that add a connection, a secret, an endpoint or stored personal data answer its seven questions in order, and write down an answer that does not hold.

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs).

**Part of**

- [Account setup as a small game](/docs/pattern-library/account-setup) (conditional)

**Referenced by**

- [Step-up verification](/docs/pattern-library/step-up-verification)
- [Cross-device sign-in](/docs/pattern-library/cross-device-sign-in)


---

_Machine-readable record: `passkeys` in `pattern-library/registry.json`._
