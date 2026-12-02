---
title: "Multi-step and dynamic forms"
description: "Wizard (per-step schema validation), dynamic array fields, and dependent/cascading field patterns built on top of Superforms."
category: "Forms & Validation"
---

# Multi-step and dynamic forms

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** Forms & Validation · **Tier:** light · **Maturity (derived):** implemented (health: 3 unverified-showcase) · **Risk:** low — client-side wizard/form state only

Wizard (per-step schema validation), dynamic array fields, and dependent/cascading field patterns built on top of Superforms.

**When to use:** Use when a form spans multiple steps, has user-added repeating fields, or has fields whose options depend on another field's value.

**Capabilities:** multi-step wizard · dependent fields

[Explore its composition, dependencies, evidence and adoption plan](/docs/pattern-library/explorer?id=multi-step-forms)

## Docs

- [docs/blueprint/forms.md](/docs/blueprint/forms) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/forms.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/forms.md))

## Code

- `src/lib/schemas/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/schemas) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/schemas))

## Proof

- [`/showcases/forms/patterns/wizard`](/showcases/forms/patterns/wizard)
- [`/showcases/forms/patterns/dynamic`](/showcases/forms/patterns/dynamic)
- [`/showcases/forms/patterns/dependent`](/showcases/forms/patterns/dependent)

## Relationships

**Builds on (must be available; the target’s own equivalent satisfies it)**

- [Schema-validated forms](/docs/pattern-library/schema-validated-forms) — Wizard steps, array fields and dependent fields are built on the schema-validated form stack.


---

_Machine-readable record: `multi-step-forms` in `pattern-library/registry.json`._
