---
title: "Schema and type inference"
description: "Drizzle table definitions split across pgSchema() namespaces, one per domain, and re-exported from a single schema index for compile-time type inference."
category: "Databases & Storage"
---

# Schema and type inference

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** Databases & Storage · **Tier:** light · **Maturity (derived):** demonstrated (health: 1 unverified-showcase) · **Risk:** medium — external managed service (Neon Postgres)

Drizzle table definitions split across pgSchema() namespaces, one per domain, and re-exported from a single schema index for compile-time type inference.

**When to use:** Use when adding or changing database tables and query results need to stay type-safe end to end.

**Capabilities:** schema definition · type inference

[Explore its composition, dependencies, evidence and adoption plan](/ontology/schema-type-inference)

**Needs:** required relational-db · v10r's implementation uses vector-search

## Avoid when

- The types alone are the guard: name each column in select, returning and values, or a rename gets past the type check

## Docs

- [docs/blueprint/db/relational.md](/docs/blueprint/db/relational) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/db/relational.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/db/relational.md))
- [docs/stack/data/drizzle.md](/docs/stack/drizzle) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/stack/data/drizzle.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/stack/data/drizzle.md))

## Code

- `src/lib/server/db/schema/desk/` — One small namespace to copy from ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/server/db/schema/desk) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/server/db/schema/desk))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/server/db/schema-filter.gate.test.ts` — supports claims only (passed, current; covers no invariant) · claims: The drizzle-kit schemaFilter lists exactly the declared pgSchema namespaces, so a new namespace cannot be left out of a push. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/db/schema-filter.gate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/db/schema-filter.gate.test.ts))

## Proof

- [`/showcases/db/relational/types`](/showcases/db/relational/types)

## Relationships

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.


---

_Machine-readable record: `schema-type-inference` in `pattern-library/registry.json`._
