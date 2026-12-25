---
title: "Loading states"
description: "Defines visual feedback for initial load, navigation, data fetch, action, and streaming states using skeleton screens and a navigation progress bar."
category: "App Shell & Navigation"
---

# Loading states

> Generated from `pattern-library/registry.json` — change it there and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation._

**Kind:** pattern — build it in the target project

**Category:** App Shell & Navigation · **Tier:** light · **Maturity (derived):** demonstrated · **Risk:** low — structural pattern, no external services

Defines visual feedback for initial load, navigation, data fetch, action, and streaming states using skeleton screens and a navigation progress bar.

**When to use:** Reach for it when a page or component needs perceived-performance feedback while data or a route is loading.

**Capabilities:** loading skeletons · navigation progress

[Explore its composition, dependencies, evidence and adoption plan](/ontology/loading-states)

## Avoid when

- The answer usually arrives within a moment: a placeholder that flashes is worse than none

## Docs

- [docs/blueprint/app-shell/loading-states.md](/docs/blueprint/app-shell/loading-states) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/app-shell/loading-states.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/app-shell/loading-states.md))

## Code

- `src/lib/components/primitives/skeleton/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/components/primitives/skeleton) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/components/primitives/skeleton))
- `src/lib/components/shell/NavigationProgress.svelte` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/shell/NavigationProgress.svelte) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/shell/NavigationProgress.svelte))

## Evidence

_What each check covers and its current result (generated ledger)._

- browser-test `tests/browser/ui-showcases.spec.ts` (2 selected test groups) — supports claims only (passed, current; covers no invariant) · claims: A running action is disabled and announced; skeletons take space and are announced. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/tests/browser/ui-showcases.spec.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/tests/browser/ui-showcases.spec.ts))
- unit-test `src/lib/components/primitives/skeleton/skeleton.render.test.ts` (1 selected test group) — supports claims only (passed, current; covers no invariant) · claims: Placeholders are hidden from assistive technology and render the same on server and client ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/primitives/skeleton/skeleton.render.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/primitives/skeleton/skeleton.render.test.ts))

## Proof

- [`/showcases/ui/components/primitives`](/showcases/ui/components/primitives) — Skeleton variants in the data-display section

## Relationships

**Applies (principles to review the work against)**

- [Design philosophy & three-tier theming](/docs/pattern-library/design-philosophy) — Visual design decisions and new tokens in these records follow its content-first, accessibility-driven principles and the three-tier token layering.

**Assumes (platform conventions in scope)**

- [Component-first UI system](/docs/pattern-library/component-system) — UI records are built from the layered component system (component-first).


---

_Machine-readable record: `loading-states` in `pattern-library/registry.json`._
