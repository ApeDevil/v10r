---
title: "Schema-validated forms"
description: "The default form stack: one schema per form (Valibot) validated on the server and enhanced on the client (Superforms), type-safe and progressive-enhancement…"
category: "Forms & Validation"
---

# Schema-validated forms

> Generated from `pattern-library/registry.json` — change it there and run `bun run patterns:build`.

**Kind:** pattern — build it in the target project

**Category:** Forms & Validation · **Tier:** deep · **Maturity (derived):** demonstrated (health: 6 unverified-showcase) · 1/4 invariants verified, 3 partial · **Risk:** low — form validation only, no external services

The default form stack: one schema per form (Valibot) validated on the server and enhanced on the client (Superforms), type-safe and progressive-enhancement friendly, with the confirm-before-submit, reset-after-submit and edit-existing-data variants layered on the same flow.

**When to use:** Use as the default for any non-auth form (CRUD, settings, contact) needing server-validated, progressively-enhanced submission, including forms that confirm before submitting, clear after success or pre-populate from existing data.

**Capabilities:** form validation · progressive enhancement · confirm submit · reset after submit · edit forms

[Explore its composition, dependencies, evidence and adoption plan](/ontology/schema-validated-forms)

## Avoid when

- A command that only names its target (delete, approve) — read it with commandFields instead of a form schema

## Alternatives

- **One command posted by a button** — prefer when the post names a target and carries no text
- **Several steps with one schema each** — prefer when the form is long and each step can be checked by itself

## Docs

- [docs/blueprint/forms.md](/docs/blueprint/forms) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/forms.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/forms.md))
- [docs/stack/forms/superforms.md](/docs/stack/superforms) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/stack/forms/superforms.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/stack/forms/superforms.md))

## Code

- `src/lib/schemas/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/schemas) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/schemas))
- `src/lib/components/composites/form-field/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/components/composites/form-field) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/components/composites/form-field))
- `src/lib/schemas/input-boundary.test.ts` — The gate over every text field ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/schemas/input-boundary.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/schemas/input-boundary.test.ts))

## Evidence

_What each check covers and its current result (generated ledger)._

- unit-test `src/lib/schemas/input-boundary.test.ts` (1 selected test group) — verifies (passed, current) · covers text-is-bounded · claims: Every text field has a limit and refuses what PostgreSQL text cannot hold. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/schemas/input-boundary.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/schemas/input-boundary.test.ts))
- unit-test `src/routes/[[locale=locale]]/(public)/showcases/forms/forms.test.ts` (2 selected test groups) — partially verifies (passed, current) · covers server-decides (partly), input-comes-back (partly), errors-reach-controls (partly) · claims: An invalid post returns the submitted values with one error per bad field, and labels and errors reach their controls. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/routes/[[locale=locale]]/(public)/showcases/forms/forms.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/routes/[[locale=locale]]/(public)/showcases/forms/forms.test.ts))

## Proof

- [`/showcases/forms`](/showcases/forms)
- [`/showcases/forms/basics/contact`](/showcases/forms/basics/contact) — Basic forms — Reference contact and settings forms demonstrating the standard Superforms + Valibot schema and server-action wiring for a single-step form. Reference when building a straightforward single-step form such as a contact or settings page.
- [`/showcases/forms/basics/settings`](/showcases/forms/basics/settings) — Basic forms
- [`/showcases/forms/advanced/confirm`](/showcases/forms/advanced/confirm) — Advanced form tactics — Confirmation-modal submit, reset-after-submit, and edit-with-existing-data patterns layered on top of the base Superforms flow. Use when a form needs to confirm before submitting, clear itself after a successful submit, or pre-populate from existing data.
- [`/showcases/forms/advanced/reset`](/showcases/forms/advanced/reset) — Advanced form tactics
- [`/showcases/forms/advanced/edit`](/showcases/forms/advanced/edit) — Advanced form tactics

## Invariants

- `server-decides` [partially verified] The server checks every post against the schema, whatever the browser already checked.
- `input-comes-back` [partially verified] An invalid post answers with the submitted values and one error for each bad field.
- `errors-reach-controls` [partially verified] A label and an error are tied to the control they are about, and an error adds to the field’s description.
- `text-is-bounded` [verified] Every text field has a longest length and refuses characters the database cannot store.

## Emulation notes

- Keep one schema per form in a file both sides may import, and put rules that need the database (is this name taken) in the action, after the schema passed.
- Make the form work without script first, then enhance it. A post that only works through fetch loses the visitor’s text when the script fails.
- Never send a password or a card number back with the submitted values.
- In React the same shape is a server action, a Zod or Valibot schema and a state that carries values and errors.

## Relationships

**Applies (principles to review the work against)**

- [Design philosophy & three-tier theming](/docs/pattern-library/design-philosophy) — Visual design decisions and new tokens in these records follow its content-first, accessibility-driven principles and the three-tier token layering.

**Assumes (platform conventions in scope)**

- [Component-first UI system](/docs/pattern-library/component-system) — UI records are built from the layered component system (component-first).

**Built on by**

- [Validation timing](/docs/pattern-library/validation-timing)
- [Multi-step and dynamic forms](/docs/pattern-library/multi-step-forms)
- [Form draft recovery](/docs/pattern-library/form-draft-recovery)


---

_Machine-readable record: `schema-validated-forms` in `pattern-library/registry.json`._
