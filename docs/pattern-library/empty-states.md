---
title: "Empty states"
description: "Standardizes the anatomy (icon, title, description, action) for UI shown when there is no data — first-run, zero search results, deleted content, or error…"
category: "App Shell & Navigation"
---

# Empty states

> Generated from `pattern-library/registry.json` — change it there and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation._

**Kind:** pattern — build it in the target project

**Category:** App Shell & Navigation · **Tier:** light · **Maturity (derived):** demonstrated · **Risk:** low — structural pattern, no external services

Standardizes the anatomy (icon, title, description, action) for UI shown when there is no data — first-run, zero search results, deleted content, or error recovery.

**When to use:** Reach for it when a list, search, or page has no data to render and needs a first-run or zero-result affordance instead of a blank screen.

**Capabilities:** empty state ui

[Explore its composition, dependencies, evidence and adoption plan](/ontology/empty-states)

## Avoid when

- Loading failed: show an error with a retry, never "nothing here"

## Docs

- [docs/blueprint/app-shell/empty-states.md](/docs/blueprint/app-shell/empty-states) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/app-shell/empty-states.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/app-shell/empty-states.md))

## Code

- `src/lib/components/composites/empty-state/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/components/composites/empty-state) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/components/composites/empty-state))

## Evidence

_What each check covers and its current result (generated ledger)._

- browser-test `tests/browser/ui-showcases.spec.ts` (1 selected test group) — supports claims only (passed, current; covers no invariant) · claims: The empty state names what is missing. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/tests/browser/ui-showcases.spec.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/tests/browser/ui-showcases.spec.ts))
- unit-test `src/lib/components/composites/empty-state/empty-state.render.test.ts` (1 selected test group) — supports claims only (passed, current; covers no invariant) · claims: Icon, title, reason and action render, and absent parts leave no box ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/composites/empty-state/empty-state.render.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/composites/empty-state/empty-state.render.test.ts))

## Proof

- [`/showcases/ui/components/composites`](/showcases/ui/components/composites) — EmptyState in the feedback section

## Relationships

**Applies (principles to review the work against)**

- [Design philosophy & three-tier theming](/docs/pattern-library/design-philosophy) — Visual design decisions and new tokens in these records follow its content-first, accessibility-driven principles and the three-tier token layering.

**Assumes (platform conventions in scope)**

- [Component-first UI system](/docs/pattern-library/component-system) — UI records are built from the layered component system (component-first).


---

_Machine-readable record: `empty-states` in `pattern-library/registry.json`._
