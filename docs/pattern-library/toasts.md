---
title: "Toasts"
description: "Ephemeral, stacking feedback messages (success/error/warning/info) shown in response to user-initiated actions, distinct from the persistent notification…"
category: "App Shell & Navigation"
---

# Toasts

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** App Shell & Navigation · **Tier:** light · **Maturity (derived):** demonstrated (health: 1 unverified-showcase) · **Risk:** low — structural pattern, no external services

Ephemeral, stacking feedback messages (success/error/warning/info) shown in response to user-initiated actions, distinct from the persistent notification center.

**When to use:** Reach for it when giving immediate feedback for a user action such as a save, delete, or copy, optionally with an undo affordance.

**Capabilities:** toast notifications · stacking feedback

[Explore its composition, dependencies, evidence and adoption plan](/ontology/toasts)

## Avoid when

- The message is the only place to learn a fact or fix an error: keep it in the page

## Alternatives

- **Inline status next to the control** — prefer when the result belongs to one field or button

## Docs

- [docs/blueprint/app-shell/toast.md](/docs/blueprint/app-shell/toast) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/app-shell/toast.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/app-shell/toast.md))

## Code

- `src/lib/components/composites/toast/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/components/composites/toast) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/components/composites/toast))
- `src/lib/state/toast.svelte.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/state/toast.svelte.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/state/toast.svelte.ts))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/state/toast.svelte.test.ts` (1 selected test group) — supports claims only (passed, current; covers no invariant) · claims: A toast expires only after it was on screen, and its clock stops while the reader is on it ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/state/toast.svelte.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/state/toast.svelte.test.ts))

## Proof

- [`/showcases/shell/toasts`](/showcases/shell/toasts)

## Relationships

**Applies (principles to review the work against)**

- [Design philosophy & three-tier theming](/docs/pattern-library/design-philosophy) — Visual design decisions and new tokens in these records follow its content-first, accessibility-driven principles and the three-tier token layering.

**Assumes (platform conventions in scope)**

- [Component-first UI system](/docs/pattern-library/component-system) — UI records are built from the layered component system (component-first); they assume it rather than build it.


---

_Machine-readable record: `toasts` in `pattern-library/registry.json`._
