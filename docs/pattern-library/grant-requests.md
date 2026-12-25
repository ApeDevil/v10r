---
title: "Grant requests"
description: "A request-approve-expire workflow where users request a named capability, an admin approves or denies it, and pending requests auto-expire after 14 days."
category: "Identity & Access"
---

# Grant requests

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** Identity & Access · **Tier:** light · **Maturity (derived):** implemented (health: 2 stale) · **Risk:** low — application-level authorization logic, Postgres-backed

A request-approve-expire workflow where users request a named capability, an admin approves or denies it, and pending requests auto-expire after 14 days.

**When to use:** Use in place of static roles when access to a feature, such as blog authoring, needs an auditable grant/revoke lifecycle.

**Capabilities:** capability grants

[Explore its composition, dependencies, evidence and adoption plan](/ontology/grant-requests)

**Needs:** required relational-db · conditional scheduler (when grant requests expire on a schedule)

## Avoid when

- A fixed operator set is enough: an environment list of admin ids needs no tables or approval queue

## Docs

- [docs/blueprint/auth.md](/docs/blueprint/auth) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/auth.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/auth.md))

## Code

- `src/lib/server/auth/grants.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/auth/grants.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/auth/grants.ts))
- `src/lib/server/auth/grant-requests.ts` — Decision, right, audit rows and session deletion share one transaction; the deciding UPDATE checks the age, so expiry never waits for the cleanup ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/auth/grant-requests.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/auth/grant-requests.ts))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/server/http/guards.test.ts` (2 selected test groups) — stale · claims: guardApiBlogAuthor returns the user for a blog-author grant or an admin, 401 when unauthenticated and 403 for a signed-in user without the grant. readsGrants loads grants only for /api/blog/* paths, and a source scan finds no reader of locals.grants or importer of guardApiBlogAuthor outside that predicate. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/http/guards.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/http/guards.test.ts))
- db-test `src/lib/server/auth/grants.pglite.test.ts` — stale · claims: One pending request per user and capability; approval creates the grant, denial does not, and a request resolves once; requests older than 14 days expire while resolved ones never do. A request older than 14 days can be neither approved nor denied, whether or not the cleanup has run; the refusal leaves no right, audit row or sign-out. Granting and revoking delete the user's sessions; revoked grants stay as history. A decision, its right, its audit rows and the session deletion are stored together or not at all. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/auth/grants.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/auth/grants.pglite.test.ts))

## Relationships

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.


---

_Machine-readable record: `grant-requests` in `pattern-library/registry.json`._
