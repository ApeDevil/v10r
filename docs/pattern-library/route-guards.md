---
title: "Route guards & per-route authorization"
description: "Server-side guard functions that check a user's capability grants or admin status before allowing access to a route or API endpoint."
category: "Identity & Access"
---

# Route guards & per-route authorization

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** Identity & Access · **Tier:** light · **Maturity (derived):** demonstrated (health: 1 unverified-showcase) · **Risk:** low — application-level authorization logic, no external calls

Server-side guard functions that check a user's capability grants or admin status before allowing access to a route or API endpoint.

**When to use:** Use on any route or endpoint that must restrict access beyond plain authentication: admin pages answer 404 to non-admins, JSON endpoints answer 401 or 403.

**Capabilities:** authorization guards

[Explore its composition, dependencies, evidence and adoption plan](/ontology/route-guards)

## Avoid when

- A layout load is the only guard: it runs before neither endpoints nor form actions, so guard each of those itself
- The return address is checked only when written: check it against your own origin again after sign-in, or it is an open redirect

## Docs

- [docs/blueprint/auth.md](/docs/blueprint/auth) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/auth.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/auth.md))

## Code

- `src/lib/server/http/guards.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/http/guards.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/http/guards.ts))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- db-test `src/lib/server/auth/authorization-boundary.pglite.test.ts` (2 selected test groups) — supports claims only (passed, current; covers no invariant) · claims: Protected handlers refuse a session without the right, and a revoked one also with Redis down. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/auth/authorization-boundary.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/auth/authorization-boundary.pglite.test.ts))
- unit-test `src/lib/server/http/guards.test.ts` — supports claims only (passed, current; covers no invariant) · claims: Each guard refuses a missing user and a user without the right: pages redirect or answer 404, JSON guards answer 401 or 403; an unset admin list admits no one. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/http/guards.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/http/guards.test.ts))
- unit-test `src/lib/server/security/authz-coverage.gate.test.ts` — supports claims only (passed, current; covers no invariant) · claims: Every endpoint method and every file with form actions names a guard or is allow-listed with a reason. It proves a guard is mentioned, not that it is reached. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/security/authz-coverage.gate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/security/authz-coverage.gate.test.ts))

## Proof

- [`/showcases/auth/authz`](/showcases/auth/authz)

## Relationships

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.

**Built on by**

- [Admin area, guards & data-table pattern](/docs/pattern-library/admin-area)
- [Comments](/docs/pattern-library/comments)


---

_Machine-readable record: `route-guards` in `pattern-library/registry.json`._
