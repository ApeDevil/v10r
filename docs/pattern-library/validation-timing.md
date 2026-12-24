---
title: "Validation timing"
description: "Demonstrates the three Superforms validation timing strategies: realtime (oninput), debounced async server checks, and onblur/server-only validation."
category: "Forms & Validation"
---

# Validation timing

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** Forms & Validation · **Tier:** light · **Maturity (derived):** demonstrated (health: 3 unverified-showcase) · **Risk:** low — client/server validation only

Demonstrates the three Superforms validation timing strategies: realtime (oninput), debounced async server checks, and onblur/server-only validation.

**When to use:** Use when deciding how aggressively a field should validate, e.g. instant feedback vs. debounced async server checks vs. submit-time only.

**Capabilities:** validation timing · async validation

[Explore its composition, dependencies, evidence and adoption plan](/ontology/validation-timing)

## Docs

- [docs/blueprint/forms.md](/docs/blueprint/forms) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/forms.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/forms.md))
- [docs/stack/forms/valibot.md](/docs/stack/valibot) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/stack/forms/valibot.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/stack/forms/valibot.md))

## Code

- `src/lib/schemas/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/schemas) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/schemas))
- `src/lib/server/showcases/username-availability.ts` — One check shared by the hint endpoint and the action ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/showcases/username-availability.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/showcases/username-availability.ts))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/routes/[[locale=locale]]/(public)/showcases/forms/forms.test.ts` (1 selected test group) — supports claims only (passed, current; covers no invariant) · claims: A taken username is refused on submit even when the availability hint never ran. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/routes/[[locale=locale]]/(public)/showcases/forms/forms.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/routes/[[locale=locale]]/(public)/showcases/forms/forms.test.ts))

## Proof

- [`/showcases/forms/validation/realtime`](/showcases/forms/validation/realtime)
- [`/showcases/forms/validation/async`](/showcases/forms/validation/async)
- [`/showcases/forms/validation/server`](/showcases/forms/validation/server)

## Relationships

**Builds on (must be available; the target’s own equivalent satisfies it)**

- [Schema-validated forms](/docs/pattern-library/schema-validated-forms) — The three timing strategies are options of the schema-validated form stack.

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs); they assume this layering instead of rebuilding it.


---

_Machine-readable record: `validation-timing` in `pattern-library/registry.json`._
