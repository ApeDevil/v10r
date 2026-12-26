---
title: "Route guards & per-route authorization"
description: "Server-side guard functions that check a user's capability grants or admin status before allowing access to a route or API endpoint."
category: "Identity & Access"
---

# Route guards & per-route authorization

> Generated from `pattern-library/registry.json` — change it there and run `bun run patterns:build`.

**Kind:** pattern — build it in the target project

**Category:** Identity & Access · **Tier:** deep · **Maturity (derived):** proven (health: 1 unverified-showcase) · 5/5 invariants verified · **Risk:** low — application-level authorization logic, no external calls

Server-side guard functions that check a user's capability grants or admin status before allowing access to a route or API endpoint.

**When to use:** Use on any route or endpoint that must restrict access beyond plain authentication: admin pages answer 404 to non-admins, JSON endpoints answer 401 or 403.

**Capabilities:** authorization guards

[Explore its composition, dependencies, evidence and adoption plan](/ontology/route-guards)

## Avoid when

- A layout load is the only guard: it runs before neither endpoints nor form actions, so guard each of those itself
- The return address is checked only when written: check it against your own origin again after sign-in, or it is an open redirect

## Alternatives

- **Row-level security in the database** — prefer when several programs read the same tables and all must obey the same rule

## Docs

- [docs/blueprint/auth.md](/docs/blueprint/auth) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/auth.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/auth.md))

## Code

- `src/lib/server/http/guards.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/http/guards.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/http/guards.ts))
- `src/lib/server/security/authz-coverage.gate.test.ts` — The test that lists every door ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/security/authz-coverage.gate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/security/authz-coverage.gate.test.ts))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- db-test `src/lib/server/auth/authorization-boundary.pglite.test.ts` (2 selected test groups) — verifies (passed, current) · covers revoked-is-out · claims: Protected handlers refuse a session without the right, and a revoked one also with Redis down. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/auth/authorization-boundary.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/auth/authorization-boundary.pglite.test.ts))
- unit-test `src/lib/server/http/guards.test.ts` — verifies (passed, current) · covers refusal-fits-the-door, not-yours-is-missing, no-list-no-admin · claims: Each guard refuses a missing user and a user without the right: pages redirect or answer 404, JSON guards answer 401 or 403; an unset admin list admits no one. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/http/guards.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/http/guards.test.ts))
- unit-test `src/lib/server/security/authz-coverage.gate.test.ts` — verifies (passed, current) · covers every-door-names-a-guard · claims: Every endpoint method and every file with form actions names a guard or is allow-listed with a reason. It proves a guard is mentioned, not that it is reached. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/security/authz-coverage.gate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/security/authz-coverage.gate.test.ts))

## Proof

- [`/showcases/auth/authz`](/showcases/auth/authz)

## Invariants

- `refusal-fits-the-door` [verified] A page guard redirects to sign-in or answers 404; an endpoint guard returns 401 or 403 and never throws.
- `not-yours-is-missing` [verified] A record that belongs to someone else answers like one that does not exist.
- `no-list-no-admin` [verified] With the list of administrators unset nobody is one, and an id counts only as a whole.
- `revoked-is-out` [verified] A revoked session or grant is refused on the next request, also while the shared store is down.
- `every-door-names-a-guard` [verified] Every endpoint and form action names a guard or stands on a list with a reason.

## Emulation notes

- Return the checked user from the guard and use that value. The type then proves that the check ran.
- Put the owner into the query itself (where id and owner match). A check after the read is one forgotten line away from a leak.
- Give administrators by an immutable id, not by email address: an address can be claimed again.
- A test that lists every route file and looks for a guard finds the new endpoint nobody protected. Start it with a list of reasons, not of file names.

## Relationships

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs).

**Built on by**

- [Admin area, guards & data-table pattern](/docs/pattern-library/admin-area)
- [Comments](/docs/pattern-library/comments)


---

_Machine-readable record: `route-guards` in `pattern-library/registry.json`._
