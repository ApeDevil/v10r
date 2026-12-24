---
title: "Translated database content"
description: "A source-column plus JSONB-sidecar convention (e.g. name / name_i18n) for translating short database fields, resolved at read time by the tc() helper with an…"
category: "Internationalization (i18n)"
---

# Translated database content

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** Internationalization (i18n) · **Tier:** light · **Maturity (derived):** demonstrated · **Risk:** low — schema convention, no external services

A source-column plus JSONB-sidecar convention (e.g. name / name_i18n) for translating short database fields, resolved at read time by the tc() helper with an explicit locale argument.

**When to use:** Use when a database field (title, name, summary) needs per-locale translations stored alongside the English canonical value.

**Capabilities:** db content translation · jsonb sidecar

[Explore its composition, dependencies, evidence and adoption plan](/ontology/translated-database-content)

**Needs:** required relational-db

## Docs

- [docs/blueprint/i18n.md](/docs/blueprint/i18n) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/i18n.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/i18n.md))

## Code

- `src/lib/i18n/translate.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/i18n/translate.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/i18n/translate.ts))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/i18n/translate.test.ts` (1 selected test group) — supports claims only (passed, current; covers no invariant) · claims: tc() returns the requested translation, else the source, else the first non-empty translation, else an empty string; an empty translation counts as missing. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/i18n/translate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/i18n/translate.test.ts))

---

_Machine-readable record: `translated-database-content` in `pattern-library/registry.json`._
