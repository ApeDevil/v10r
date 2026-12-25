---
title: "Queries/mutations split"
description: "Splits each domain's database access into separate queries.ts (reads) and mutations.ts (writes) modules."
category: "Databases & Storage"
---

# Queries/mutations split

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** Databases & Storage · **Tier:** light · **Maturity (derived):** demonstrated (health: 1 unverified-showcase) · **Risk:** low — code organization pattern, no external dependency

Splits each domain's database access into separate queries.ts (reads) and mutations.ts (writes) modules.

**When to use:** Apply when structuring a new domain's database layer so reads and writes stay independently reusable across UI, API, and job clients.

**Capabilities:** code organization

[Explore its composition, dependencies, evidence and adoption plan](/ontology/queries-mutations-split)

**Needs:** required relational-db · v10r's implementation uses vector-search

## Avoid when

- A read and a write must be one atomic statement (a queue claim, a compare-and-swap) — that belongs in mutations.ts whole

## Docs

- [docs/codebase-organization.md](/docs/codebase-organization) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/codebase-organization.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/codebase-organization.md))

## Code

- `src/lib/server/db/desk/` — One domain split in two; the owner check is part of each statement ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/server/db/desk) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/server/db/desk))
- `src/lib/server/db/reads-writes.gate.test.ts` — Fails when a queries.ts writes ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/db/reads-writes.gate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/db/reads-writes.gate.test.ts))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/server/db/reads-writes.gate.test.ts` — supports claims only (passed, current; covers no invariant) · claims: No queries module under src/lib/server contains a write (insert, update or delete); the scan is checked to find the modules and to recognise a write. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/db/reads-writes.gate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/db/reads-writes.gate.test.ts))

## Proof

- [`/showcases/db/relational/mutability`](/showcases/db/relational/mutability)

## Relationships

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.


---

_Machine-readable record: `queries-mutations-split` in `pattern-library/registry.json`._
