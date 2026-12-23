---
title: "Audit log"
description: "An audit trail of privileged admin actions that the database refuses to edit, kept for a set period — who did what to which record, when — under the admin…"
category: "Admin & Privacy"
---

# Audit log

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** Admin & Privacy · **Tier:** light · **Maturity (derived):** implemented (health: 2 not-run · 1 unverified-showcase) · **Risk:** medium — audit integrity and flag correctness affect privileged operations

An audit trail of privileged admin actions that the database refuses to edit, kept for a set period — who did what to which record, when — under the admin server module (which also hosts the site-announcements feature).

**When to use:** Use when an admin action needs to be logged.

**Capabilities:** audit log

[Explore its composition, dependencies, evidence and adoption plan](/ontology/audit-log)

**Needs:** required relational-db

## Docs

- `docs/blueprint/admin/README.md` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/admin/README.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/admin/README.md))

## Code

- `src/lib/server/admin/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/server/admin) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/server/admin))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- db-test `src/lib/server/admin/audit-csv.pglite.test.ts` (3 selected test groups) — not executed · claims: An event records who did what to which record and rolls back with the change it belongs to. A date range includes its whole first and last UTC day; paging rows of one instant repeats and loses none. The CSV export neutralizes spreadsheet formulas. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/admin/audit-csv.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/admin/audit-csv.pglite.test.ts))
- db-test `src/lib/server/db/persistence-constraints.pglite.test.ts` (1 selected test group) — not executed · claims: The database refuses to change an audit row and still lets retention delete it. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/db/persistence-constraints.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/db/persistence-constraints.pglite.test.ts))

## Proof

- [`/admin`](/admin) (app route, no showcase)

## Relationships

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.


---

_Machine-readable record: `audit-log` in `pattern-library/registry.json`._
