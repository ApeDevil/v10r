---
title: "Auth forms"
description: "Passwordless login (magic link + OTP) and OAuth forms built directly on the Better Auth client instead of Superforms, since Better Auth already handles rate…"
category: "Forms & Validation"
---

# Auth forms

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** Forms & Validation · **Tier:** light · **Maturity (derived):** implemented (health: 1 unverified-showcase) · **Risk:** medium — authentication flow, delegated to Better Auth client

Passwordless login (magic link + OTP) and OAuth forms built directly on the Better Auth client instead of Superforms, since Better Auth already handles rate limiting and token validation.

**When to use:** Use for any authentication entry point (email login, OTP verification, OAuth) instead of wiring the flow through Superforms.

**Capabilities:** passwordless login · oauth forms

[Explore its composition, dependencies, evidence and adoption plan](/ontology/auth-forms)

**Needs:** required email-delivery (via passwordless-auth), relational-db (via passwordless-auth)

## Docs

- [docs/blueprint/auth.md](/docs/blueprint/auth) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/auth.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/auth.md))

## Code

- `src/lib/auth-client.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/auth-client.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/auth-client.ts))
- `src/routes/[[locale=locale]]/auth/login/+page.svelte` — Email, passkey and OAuth entry ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/routes/[[locale=locale]]/auth/login/+page.svelte) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/routes/[[locale=locale]]/auth/login/+page.svelte))
- `src/routes/[[locale=locale]]/auth/verify/+page.svelte` — One labelled one-time-code input ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/routes/[[locale=locale]]/auth/verify/+page.svelte) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/routes/[[locale=locale]]/auth/verify/+page.svelte))

## Proof

- [`/showcases/forms/auth`](/showcases/forms/auth)

## Relationships

**Builds on (must be available; the target’s own equivalent satisfies it)**

- [Passwordless auth](/docs/pattern-library/passwordless-auth) — The forms drive the magic-link, OTP and OAuth flows of the auth layer directly.


---

_Machine-readable record: `auth-forms` in `pattern-library/registry.json`._
