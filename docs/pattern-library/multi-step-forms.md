---
title: "Multi-step and dynamic forms"
description: "Wizard (per-step schema validation), dynamic array fields, and dependent/cascading field patterns built on top of Superforms."
category: "Forms & Validation"
---

# Multi-step and dynamic forms

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** Forms & Validation · **Tier:** light · **Maturity (derived):** demonstrated (health: 3 unverified-showcase) · **Risk:** low — but the server must check the whole form

Wizard (per-step schema validation), dynamic array fields, and dependent/cascading field patterns built on top of Superforms.

**When to use:** Use when a form spans multiple steps, has user-added repeating fields, or has fields whose options depend on another field's value.

**Capabilities:** multi-step wizard · dependent fields

[Explore its composition, dependencies, evidence and adoption plan](/ontology/multi-step-forms)

## Docs

- [docs/blueprint/forms.md](/docs/blueprint/forms) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/forms.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/forms.md))

## Code

- `src/lib/schemas/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/schemas) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/schemas))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/routes/[[locale=locale]]/(public)/showcases/forms/forms.test.ts` (1 selected test group) — supports claims only (passed, current; covers no invariant) · claims: The server validates the whole wizard whatever step was passed, and refuses a dependent value that does not belong to its parent. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/routes/[[locale=locale]]/(public)/showcases/forms/forms.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/routes/[[locale=locale]]/(public)/showcases/forms/forms.test.ts))

## Proof

- [`/showcases/forms/patterns/wizard`](/showcases/forms/patterns/wizard)
- [`/showcases/forms/patterns/dynamic`](/showcases/forms/patterns/dynamic)
- [`/showcases/forms/patterns/dependent`](/showcases/forms/patterns/dependent)

## Relationships

**Builds on (must be available; the target’s own equivalent satisfies it)**

- [Schema-validated forms](/docs/pattern-library/schema-validated-forms) — Wizard steps, array fields and dependent fields are built on the schema-validated form stack.


---

_Machine-readable record: `multi-step-forms` in `pattern-library/registry.json`._
