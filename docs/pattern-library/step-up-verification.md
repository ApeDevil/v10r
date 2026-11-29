---
title: "Step-up verification"
description: "TOTP or a backup code re-verifies the signed-in user right before a sensitive action; a successful verification stamps a short-lived freshness key in Redis…"
category: "Identity & Access"
---

# Step-up verification

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** Identity & Access · **Tier:** light · **Maturity:** proven (verified 2026-08-20 @ 1a130d67) · **Risk:** medium — security gate; must fail closed without its freshness store

TOTP or a backup code re-verifies the signed-in user right before a sensitive action; a successful verification stamps a short-lived freshness key in Redis, and gated actions fail closed in production when the stamp is absent or Redis is unavailable.

**When to use:** Use when sensitive actions (disabling a factor, changing credentials) must require a recent second-factor verification, not just a valid session.

**Needs:** required email-delivery (via passwordless-auth), key-value-store, relational-db

## Docs

- [docs/blueprint/auth.md](/docs/blueprint/auth) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/auth.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/auth.md))

## Code

- `src/lib/server/auth/step-up.ts` — stampStepUp / requireStepUp: Redis freshness stamp, fails closed in production ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/auth/step-up.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/auth/step-up.ts))
- `src/lib/components/composites/step-up-dialog/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/components/composites/step-up-dialog) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/components/composites/step-up-dialog))

## Tests

- `src/lib/server/auth/step-up.test.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/auth/step-up.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/auth/step-up.test.ts))

## Proof

- [`/account/security`](/account/security) (app route, no showcase)

## Relationships

**Builds on (must be available; the target’s own equivalent satisfies it)**

- [Passwordless auth](/docs/pattern-library/passwordless-auth) — Step-up re-verifies a user who already holds a session from the passwordless session layer; TOTP is enrolled on that account.

**References (context only, never a step)**

- [Passkeys](/docs/pattern-library/passkeys) — The other second credential of the same account; both report through the factor-change chokepoint.

**Applies (principles to review the work against)**

- [Design philosophy & three-tier theming](/docs/pattern-library/design-philosophy) — Visual design decisions and new tokens in these records follow its content-first, accessibility-driven principles and the three-tier token layering.

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.
- [Component-first UI system](/docs/pattern-library/component-system) — UI records are built from the layered component system (component-first); they assume it rather than build it.


---

_Machine-readable record: `step-up-verification` in `pattern-library/registry.json`._
