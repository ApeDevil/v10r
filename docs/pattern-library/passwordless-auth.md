---
title: "Passwordless auth"
description: "Session-based authentication through Better Auth with a magic link or a six-digit code, each its own single-use email that expires in five minutes, with no…"
category: "Identity & Access"
---

# Passwordless auth

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** Identity & Access · **Tier:** light · **Maturity (derived):** demonstrated (health: 1 unverified-showcase) · **Risk:** medium — external managed service (email delivery)

Session-based authentication through Better Auth with a magic link or a six-digit code, each its own single-use email that expires in five minutes, with no passwords stored.

**When to use:** Use as the primary sign-in method to avoid password-related breach risk and reset friction.

**Capabilities:** magic link · otp

[Explore its composition, dependencies, evidence and adoption plan](/ontology/passwordless-auth)

**Needs:** required email-delivery, relational-db

## Avoid when

- Users cannot count on their mailbox: a failed or delayed email is a failed sign-in, so pair it with passkeys or OAuth

## Alternatives

- **Passkeys as the primary credential** — prefer when sign-in must resist phishing; an emailed code can be relayed

## Docs

- [docs/blueprint/auth.md](/docs/blueprint/auth) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/auth.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/auth.md))
- [docs/stack/auth/better-auth.md](/docs/stack/better-auth) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/stack/auth/better-auth.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/stack/auth/better-auth.md))

## Code

- `src/lib/server/auth/index.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/auth/index.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/auth/index.ts))
- `src/lib/auth-client.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/auth-client.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/auth-client.ts))
- `src/lib/server/auth/send-auth-email.ts` — The one function to replace for another mail provider (RESEND_API_KEY, RESEND_FROM_EMAIL) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/auth/send-auth-email.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/auth/send-auth-email.ts))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- db-test `src/lib/server/auth/email-sign-in.pglite.test.ts` — supports claims only (passed, current; covers no invariant) · claims: A code and a link each sign in once and expire; a code dies after three wrong guesses and works only for its own address; known and unknown addresses get the same answer; a banned account gets no session. With the mail provider failing, a link request answers 500 while a code request still answers success. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/auth/email-sign-in.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/auth/email-sign-in.pglite.test.ts))

## Proof

- [`/showcases/auth/authn`](/showcases/auth/authn)

## Relationships

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.

**Built on by**

- [MCP authorization](/docs/pattern-library/mcp-authorization)
- [Session lifecycle UI](/docs/pattern-library/session-lifecycle-ui)
- [Auth forms](/docs/pattern-library/auth-forms)
- [Passkeys](/docs/pattern-library/passkeys)
- [Step-up verification](/docs/pattern-library/step-up-verification)

**Referenced by**

- [OAuth sign-in](/docs/pattern-library/oauth-sign-in)


---

_Machine-readable record: `passwordless-auth` in `pattern-library/registry.json`._
