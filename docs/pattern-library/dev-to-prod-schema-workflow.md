---
title: "Dev-to-prod schema workflow"
description: "Move database structure changes from development to production without losing data: drizzle-kit push while data is disposable; once production holds real…"
category: "Database Operations"
---

# Dev-to-prod schema workflow

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** workflow — perform it as a procedure against an existing project; nothing builds on it

**Category:** Database Operations · **Tier:** light · **Maturity (derived):** implemented · **Risk:** low — dev-time workflow/config, no runtime dependency

Move database structure changes from development to production without losing data: drizzle-kit push while data is disposable; once production holds real data, a change is reviewed SQL, a diff computed offline and rehearsed on a branch copy, or versioned generate/migrate files. A person reads every statement: drops, renames (a diff shows a drop and an add) and new NOT NULLs are the dangerous ones, and production must still match the schema the diff started from.

**When to use:** Follow this while prototyping solo, and switch to reviewed SQL before a production database with real user data goes live.

**Capabilities:** schema migration workflow

[Explore its composition, dependencies, evidence and adoption plan](/ontology/dev-to-prod-schema-workflow)

**Needs:** required relational-db

## Avoid when

- Several people change the schema at once — push has no history to merge; use generated migrations from the start

## Docs

- [docs/blueprint/data/drizzle-workflow.md](/docs/blueprint/data/drizzle-workflow) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/data/drizzle-workflow.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/data/drizzle-workflow.md))
- [docs/stack/ops/cloud-database-changes.md](/docs/stack/cloud-database-changes) — Offline diff, rehearsal on a temporary branch, apply on approval ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/stack/ops/cloud-database-changes.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/stack/ops/cloud-database-changes.md))

## Code

- `drizzle.config.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/drizzle.config.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/drizzle.config.ts))
- `scripts/db/schema-diff.sh` — SQL between two commits’ schemas, no database contacted ([GitHub](https://github.com/ApeDevil/v10r/blob/main/scripts/db/schema-diff.sh) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/scripts/db/schema-diff.sh))

---

_Machine-readable record: `dev-to-prod-schema-workflow` in `pattern-library/registry.json`._
