---
title: "Audit log"
description: "An audit trail of privileged admin actions: who did what to which record, when. A change and its trail row can commit in one transaction, a database trigger…"
category: "Admin & Privacy"
---

# Audit log

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** Admin & Privacy · **Tier:** light · **Maturity (derived):** demonstrated (health: 1 unverified-showcase) · **Risk:** medium — audit integrity and flag correctness affect privileged operations

An audit trail of privileged admin actions: who did what to which record, when. A change and its trail row can commit in one transaction, a database trigger (src/lib/server/db/supplements.sql) refuses edits to a written row, and a retention job removes rows after a set period.

**When to use:** Use when staff act on other people's accounts or data and someone must later be able to show who did it.

**Capabilities:** audit log

[Explore its composition, dependencies, evidence and adoption plan](/ontology/audit-log)

**Needs:** required relational-db

## Avoid when

- The trail must withstand the database owner — the trigger refuses edits, not deletes, and an owner can disable it; send the rows to a separate write-once store
- Only an edit history of a document is wanted — keep revisions of the document instead

## Docs

- `docs/blueprint/admin/README.md` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/admin/README.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/admin/README.md))

## Code

- `src/lib/server/admin/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/server/admin) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/server/admin))
- `src/lib/server/db/supplements.sql` — The trigger that refuses UPDATE; the Drizzle schema alone does not ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/db/supplements.sql) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/db/supplements.sql))
- `src/lib/server/admin/audit.ts` — recordAuditEvent takes the transaction ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/admin/audit.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/admin/audit.ts))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- db-test `src/lib/server/admin/audit-csv.pglite.test.ts` (3 selected test groups) — supports claims only (passed, current; covers no invariant) · claims: An event records who did what to which record and rolls back with the change it belongs to. A date range includes its whole first and last UTC day; paging rows of one instant repeats and loses none. The CSV export neutralizes spreadsheet formulas. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/admin/audit-csv.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/admin/audit-csv.pglite.test.ts))
- db-test `src/lib/server/db/persistence-constraints.pglite.test.ts` (1 selected test group) — supports claims only (passed, current; covers no invariant) · claims: The database refuses to change an audit row and still lets retention delete it. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/db/persistence-constraints.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/db/persistence-constraints.pglite.test.ts))

## Proof

- [`/admin`](/admin) (app route, no showcase)

## Relationships

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.


---

_Machine-readable record: `audit-log` in `pattern-library/registry.json`._
