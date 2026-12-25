---
title: "Step-up verification"
description: "TOTP or a backup code re-verifies the signed-in user right before a sensitive action; success stamps a short-lived proof for that session only, in a shared…"
category: "Identity & Access"
---

# Step-up verification

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** Identity & Access · **Tier:** light · **Maturity (derived):** demonstrated (health: 1 unverified-showcase) · **Risk:** medium — security gate; must never pass without a real verification, with or without its shared store

TOTP or a backup code re-verifies the signed-in user right before a sensitive action; success stamps a short-lived proof for that session only, in a shared key-value store (Redis) and in process memory, and gated actions refuse without it. Better Auth checks the factor; this is the freshness gate. The copy in memory counts too, and stands alone while the store is unavailable, so another instance asks again.

**When to use:** Use when sensitive actions (disabling a factor, changing credentials) must require a recent second-factor verification, not just a valid session.

**Capabilities:** step-up totp · re-verification before sensitive actions

[Explore its composition, dependencies, evidence and adoption plan](/ontology/step-up-verification)

**Needs:** required email-delivery (via passwordless-auth), relational-db · conditional key-value-store (when more than one instance serves and each cap must hold globally: only the shared store counts a key across instances; the in-process fallback bounds it per instance, so a caller spread over N instances can get up to N × max per window; or when more than one instance serves: the freshness stamp written by the verify request is readable by the instance serving the gated action only through the shared store; without it each instance sees its own stamps and asks for re-verification elsewhere)

## Avoid when

- Every user must be challenged: accounts without TOTP enrolled pass the gate, so require enrolment first
- A stolen copy of the session itself is the threat: the proof belongs to the session, so the copy passes too while it is fresh. Bind the proof to the one action (current password or code sent with it) instead

## Docs

- [docs/blueprint/auth.md](/docs/blueprint/auth) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/auth.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/auth.md))

## Code

- `src/lib/server/auth/step-up.ts` — stampStepUp / requireStepUp: Redis freshness stamp with a per-instance memory copy ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/auth/step-up.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/auth/step-up.ts))
- `src/lib/components/composites/step-up-dialog/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/components/composites/step-up-dialog) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/components/composites/step-up-dialog))
- `src/lib/server/auth/index.ts` — STEP_UP_REQUIRED_PATHS: the library endpoints the gate covers, the one returning the TOTP secret included ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/auth/index.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/auth/index.ts))
- `src/lib/server/auth/single-use-totp.ts` — Better Auth accepts a code again while its window lasts; this claims it first ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/auth/single-use-totp.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/auth/single-use-totp.ts))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/server/auth/step-up.test.ts` — supports claims only (passed, current; covers no invariant) · claims: isStepUpFresh is false before and true after stampStepUp for that session only (key stepup:session:<id> with an expiry), and another session of the same account stays unverified; in production with Redis unconfigured or throwing it neither throws nor passes without a stamp, answering from this instance's own stamps; it passes in dev without Redis. requireStepUp passes users without TOTP enrolled without touching Redis and requires a fresh stamp for enrolled users. twoFactorVerifyLimitKey keys on the pending user id across IPs, then on the client IP, then on the constant anon. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/auth/step-up.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/auth/step-up.test.ts))
- db-test `src/lib/server/auth/single-use-totp.pglite.test.ts` (2 selected test groups) — supports claims only (passed, current; covers no invariant) · claims: An accepted code is refused for every other session until it expires, one of several simultaneous uses succeeds, and a claim that cannot be stored refuses the code. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/auth/single-use-totp.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/auth/single-use-totp.pglite.test.ts))
- db-test `src/lib/server/auth/step-up-gate.pglite.test.ts` — supports claims only (passed, current; covers no invariant) · claims: For an enrolled account, reading the TOTP secret, disabling TOTP, new backup codes and passkey registration answer 403 STEP_UP_REQUIRED to a session without its own proof; a wrong code gives none, and enrolling again cannot replace the secret. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/auth/step-up-gate.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/auth/step-up-gate.pglite.test.ts))

## Proof

- [`/account/security`](/account/security) (app route, no showcase)

## Relationships

**Builds on (must be available; the target’s own equivalent satisfies it)**

- [Passwordless auth](/docs/pattern-library/passwordless-auth) — Step-up re-verifies a user who already holds a session from the passwordless session layer; TOTP is enrolled on that account.
- [Rate limiting](/docs/pattern-library/rate-limiting) — The second-factor verify endpoints run a per-account limiter, so rotating IPs cannot multiply guesses against a 6-digit TOTP space; the bound is global only through the limiter's shared store. The target's own limiter satisfies it.

**References (context only, never a step)**

- [Passkeys](/docs/pattern-library/passkeys) — The other second credential of the same account; both report through the factor-change chokepoint.

**Applies (principles to review the work against)**

- [Design philosophy & three-tier theming](/docs/pattern-library/design-philosophy) — Visual design decisions and new tokens in these records follow its content-first, accessibility-driven principles and the three-tier token layering.

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.
- [Component-first UI system](/docs/pattern-library/component-system) — UI records are built from the layered component system (component-first); they assume it rather than build it.


---

_Machine-readable record: `step-up-verification` in `pattern-library/registry.json`._
