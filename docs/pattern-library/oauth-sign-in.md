---
title: "OAuth sign-in"
description: "Sign-in with a GitHub or Google account."
category: "Identity & Access"
---

# OAuth sign-in

> Generated from `pattern-library/registry.json` — change it there and run `bun run patterns:build`.

**Kind:** pattern — build it in the target project

**Category:** Identity & Access · **Tier:** deep · **Maturity (derived):** implemented (health: 1 invalid-observation · 1 not-run · 1 unverified-showcase) · 0/5 invariants verified · **Risk:** medium — external managed service (OAuth identity providers)

Sign-in via OAuth 2.0 providers, GitHub and Google, configured as Better Auth social providers, with provider tokens encrypted at rest.

**When to use:** Offer it alongside magic link/OTP as an alternative sign-in path for users who prefer an existing provider account.

**Capabilities:** oauth sign-in

[Explore its composition, dependencies, evidence and adoption plan](/ontology/oauth-sign-in)

**Needs:** required external-api, relational-db · conditional key-value-store (when sessions must be revoked across instances (the revocation list is shared)) · v10r's implementation uses email-delivery

## Avoid when

- You need the provider's API on the user's behalf: these grants ask for identity scopes only

## Alternatives

- **Email link or code** — prefer when users may lack a provider account, or no third party should learn of the sign-in

## Docs

- [docs/blueprint/auth.md](/docs/blueprint/auth) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/auth.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/auth.md))

## Code

- `src/lib/server/auth/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/server/auth) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/server/auth))

## Evidence

_What each check covers and its current result (generated ledger)._

- db-test `src/lib/server/auth/oauth-sign-in.pglite.test.ts` — invalid observation · covers answer-belongs-to-browser, return-stays-on-site, link-only-from-inside (partly), tokens-encrypted (partly), identity-scopes-only · claims: The callback refuses a made-up or replayed state and a different browser; a return address on another site is refused; a provider sign-in never enters an existing account by its matching address; the provider token is stored encrypted. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/auth/oauth-sign-in.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/auth/oauth-sign-in.pglite.test.ts))
- db-test `src/lib/server/auth/ways-in.pglite.test.ts` (5 selected test groups) — not executed · covers link-only-from-inside · claims: A provider is linked only from the signed-in account, a provider account of somebody else is refused, and the last way in besides email cannot be removed, also by two removals at once. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/auth/ways-in.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/auth/ways-in.pglite.test.ts))

## Proof

- [`/showcases/auth/authn`](/showcases/auth/authn)

## Invariants

- `answer-belongs-to-browser` [not verified] The provider’s answer counts only in the browser that started, with the state it was given, and once.
- `return-stays-on-site` [not verified] A return address on another site is refused.
- `link-only-from-inside` [not verified] A provider account joins an existing one only from inside that account after a fresh sign-in; a matching email address is never enough.
- `tokens-encrypted` [not verified] The provider’s tokens are stored encrypted.
- `identity-scopes-only` [not verified] The request asks for identity scopes and nothing else.

## Emulation notes

- Register one callback address per environment. Preview addresses change with every build, so sign-in by a provider usually works only on the fixed ones.
- Keep the provider’s own user id as the key. An email address can change hands.
- If you never call the provider’s API, do not store its tokens at all.
- Keep a second way in. A visitor who loses the provider account otherwise loses yours.

## Relationships

**References (context only, never a step)**

- [Passwordless auth](/docs/pattern-library/passwordless-auth) — Another sign-in method on the same session layer; either works alone.

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs).


---

_Machine-readable record: `oauth-sign-in` in `pattern-library/registry.json`._
