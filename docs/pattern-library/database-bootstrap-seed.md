---
title: "Database bootstrap and seed"
description: "Scripts and seed modules that fill a database with baseline and demo data and can run again. Reference rows (tags, domains) are updated to the code's version…"
category: "Database Operations"
---

# Database bootstrap and seed

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** workflow — perform it as a procedure against an existing project; nothing builds on it

**Category:** Database Operations · **Tier:** light · **Maturity (derived):** demonstrated · **Risk:** low — dev-time tooling, no production runtime dependency

Scripts and seed modules that fill a database with baseline and demo data and can run again. Reference rows (tags, domains) are updated to the code's version; demo rows have fixed ids and are inserted only while missing, so a re-run never undoes an edit. A demo row deleted outright comes back; keep a receipt per row where a deletion must last.

**When to use:** Run when provisioning a new environment or resetting a dev database to a known-good starting state.

**Capabilities:** seeding · bootstrap

[Explore its composition, dependencies, evidence and adoption plan](/ontology/database-bootstrap-seed)

**Needs:** required relational-db · conditional graph-db (when the project mirrors its catalogue into a graph store), llm-provider (when the seed also embeds documents for retrieval)

## Docs

- `docs/blueprint/data/README.md` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/data/README.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/data/README.md))

## Code

- `src/lib/server/db/seed/` — Correct a reference row only where a value differs, so a second run leaves the other rows and their updated_at alone. ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/server/db/seed) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/server/db/seed))
- `scripts/db/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/scripts/db) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/scripts/db))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- db-test `src/lib/server/db/seed/run-seed.pglite.test.ts` — supports claims only (passed, current; covers no invariant) · claims: Against PGlite, the seed fills an empty database, and a second run neither reverts an administrator’s later changes to the demo post and announcement, revives a trashed post, nor writes into a post someone else wrote under the same slug. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/db/seed/run-seed.pglite.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/db/seed/run-seed.pglite.test.ts))

## Relationships

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.


---

_Machine-readable record: `database-bootstrap-seed` in `pattern-library/registry.json`._
