---
title: "Loading states"
description: "Defines visual feedback for initial load, navigation, data fetch, action, and streaming states using skeleton screens and a navigation progress bar."
category: "App Shell & Navigation"
---

# Loading states

> Generated from `pattern-library/registry.json` — change it there and run `bun run patterns:build`.

**Kind:** pattern — build it in the target project

**Category:** App Shell & Navigation · **Tier:** deep · **Maturity (derived):** implemented (health: 2 invalid-observation · 1 unverified-showcase) · 0/4 invariants verified · **Risk:** low — structural pattern, no external services

Defines visual feedback for initial load, navigation, data fetch, action, and streaming states using skeleton screens and a navigation progress bar.

**When to use:** Reach for it when a page or component needs perceived-performance feedback while data or a route is loading.

**Capabilities:** loading skeletons · navigation progress

[Explore its composition, dependencies, evidence and adoption plan](/ontology/loading-states)

## Avoid when

- The answer usually arrives within a moment: a placeholder that flashes is worse than none

## Alternatives

- **Show the last known content while fetching** — prefer when a stale answer is more useful than a grey box

## Docs

- [docs/blueprint/app-shell/loading-states.md](/docs/blueprint/app-shell/loading-states) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/app-shell/loading-states.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/app-shell/loading-states.md))

## Code

- `src/lib/components/primitives/skeleton/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/components/primitives/skeleton) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/components/primitives/skeleton))
- `src/lib/components/shell/NavigationProgress.svelte` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/shell/NavigationProgress.svelte) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/shell/NavigationProgress.svelte))

## Evidence

_What each check covers and its current result (generated ledger)._

- browser-test `tests/browser/ui-showcases.spec.ts` (2 selected test groups) — invalid observation · covers running-action-locked, placeholder-keeps-space (partly) · claims: A running action is disabled and announced; skeletons take space and are announced. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/tests/browser/ui-showcases.spec.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/tests/browser/ui-showcases.spec.ts))
- unit-test `src/lib/components/primitives/skeleton/skeleton.render.test.ts` (1 selected test group) — invalid observation · covers wait-said-once, same-on-both-sides (partly) · claims: Placeholders are hidden from assistive technology and render the same on server and client ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/primitives/skeleton/skeleton.render.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/primitives/skeleton/skeleton.render.test.ts))

## Proof

- [`/showcases/ui/components/primitives`](/showcases/ui/components/primitives) — Skeleton variants in the data-display section

## Invariants

- `wait-said-once` [not verified] A screen reader hears once that something loads; the placeholder bars are hidden from it.
- `same-on-both-sides` [not verified] A placeholder draws the same picture on the server and in the browser.
- `running-action-locked` [not verified] A button whose action runs is disabled and says so.
- `placeholder-keeps-space` [not verified] A placeholder takes room, so the page does not jump when the content arrives.

## Emulation notes

- Never draw random widths while rendering: server and browser disagree and the framework complains or redraws. Take them from a fixed list.
- Wait about 200 ms before showing a placeholder and then keep it for about half a second, or fast answers flicker.
- A navigation bar that creeps towards the end is a sign of life, not a measurement; do not print its number.
- Respect reduced motion: the shimmer stops, the placeholder stays.

## Relationships

**Applies (principles to review the work against)**

- [Design philosophy & three-tier theming](/docs/pattern-library/design-philosophy) — Visual design decisions and new tokens in these records follow its content-first, accessibility-driven principles and the three-tier token layering.

**Assumes (platform conventions in scope)**

- [Component-first UI system](/docs/pattern-library/component-system) — UI records are built from the layered component system (component-first).


---

_Machine-readable record: `loading-states` in `pattern-library/registry.json`._
