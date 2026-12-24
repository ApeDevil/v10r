---
title: "Database branch refresh from production"
description: "Resets the dev Neon Postgres branch from its production parent through Neon's control-plane API, recording each run in a ledger and surfacing it at an…"
category: "Database Operations"
---

# Database branch refresh from production

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** workflow — perform it as a procedure against an existing project; nothing builds on it

**Category:** Database Operations · **Tier:** light · **Maturity (derived):** demonstrated (health: 1 unverified-showcase) · **Risk:** medium — external managed service (Neon control plane), admin-only destructive op

Resets the dev Neon Postgres branch from its production parent through Neon's control-plane API, recording each run in a ledger and surfacing it at an admin-only page.

**When to use:** Use when developers need production-like data in the dev branch on demand or on a schedule, without a manual dump and restore.

**Capabilities:** branch reset · control plane api

[Explore its composition, dependencies, evidence and adoption plan](/ontology/database-branch-refresh)

**Needs:** required external-api, relational-db (pinned: postgres)

## Avoid when

- Production holds personal data that must not reach developers — the reset copies it unmasked
- The dev branch holds work worth keeping, or has child branches — the reset replaces it and is refused with children

## Docs

- [docs/blueprint/data/neon-branch-refresh.md](/docs/blueprint/data/neon-branch-refresh) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/data/neon-branch-refresh.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/data/neon-branch-refresh.md))

## Code

- `src/lib/server/neon/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/server/neon) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/server/neon))
- `src/lib/server/dbops/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/server/dbops) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/server/dbops))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/server/neon/branches.test.ts` — supports claims only (passed, current; covers no invariant) · claims: With a stubbed Neon API, a default, protected or root branch is refused as the reset target, so swapped branch ids cannot overwrite production. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/neon/branches.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/neon/branches.test.ts))
- db-test `src/lib/server/dbops/operations.pglite.test.ts` — supports claims only (passed, current; covers no invariant) · claims: One refresh may be in flight at a time; a repeated idempotency key replays without a second restore; every terminal Neon status ends the operation and frees the slot. The public view of an operation carries no branch or operation ids. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/dbops/operations.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/dbops/operations.pglite.test.ts))

## Proof

- [`/admin/db`](/admin/db) (app route, no showcase)

## Relationships

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.


---

_Machine-readable record: `database-branch-refresh` in `pattern-library/registry.json`._
