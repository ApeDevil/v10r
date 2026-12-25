---
title: "Tonal elevation engine"
description: "A pure, SSR-safe TypeScript engine that computes each surface's relative depth (parent level + 1) via Svelte context and stamps it as a data-elevation…"
category: "UI Components & Design System"
---

# Tonal elevation engine

> Generated from `pattern-library/registry.json` — change it there and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation._

**Kind:** pattern — build it in the target project

**Category:** UI Components & Design System · **Tier:** light · **Maturity (derived):** demonstrated · **Risk:** low — frontend only, no runtime side effects

A pure, SSR-safe TypeScript engine that computes each surface's relative depth (parent level + 1) via Svelte context and stamps it as a data-elevation attribute, decoupled from z-index.

**When to use:** Use when a new stacked surface (menu, dialog, panel) needs a consistent tonal depth cue that survives Bits UI portals.

**Capabilities:** surface depth · elevation context

[Explore its composition, dependencies, evidence and adoption plan](/ontology/tonal-elevation)

## Docs

- [docs/blueprint/design/tokens.md](/docs/blueprint/design/tokens) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/design/tokens.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/design/tokens.md))

## Code

- `src/lib/styles/elevation.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/styles/elevation.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/styles/elevation.ts))
- `src/lib/components/layout/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/components/layout) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/components/layout))
- `src/app.css` — The [data-elevation] fill, rim, glow and forced-colors rules ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/app.css) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/app.css))

## Evidence

_What each check covers and its current result (generated ledger)._

- browser-test `tests/browser/ui-showcases.spec.ts` (1 selected test group) — supports claims only (passed, current; covers no invariant) · claims: Four nested surfaces take levels 1 to 4; a dialog opened from the page takes 1. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/tests/browser/ui-showcases.spec.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/tests/browser/ui-showcases.spec.ts))
- unit-test `src/lib/styles/elevation.test.ts` — supports claims only (passed, current; covers no invariant) · claims: Depth is parent + 1 unless a level is given; the attribute is clamped at 4 and omitted at level 0. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/styles/elevation.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/styles/elevation.test.ts))
- unit-test `src/lib/styles/surface-nesting.test.ts` — supports claims only (passed, current; covers no invariant) · claims: Nested Surface components climb one rung each up to 4, and siblings share a rung. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/styles/surface-nesting.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/styles/surface-nesting.test.ts))
- unit-test `src/lib/styles/elevation-hardcode-guard.test.ts` — supports claims only (passed, current; covers no invariant) · claims: No component outside three teaching demos hardcodes a data-elevation value. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/styles/elevation-hardcode-guard.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/styles/elevation-hardcode-guard.test.ts))

## Proof

- [`/showcases/ui/layouts`](/showcases/ui/layouts)

## Relationships

**Applies (principles to review the work against)**

- [Design philosophy & three-tier theming](/docs/pattern-library/design-philosophy) — Visual design decisions and new tokens in these records follow its content-first, accessibility-driven principles and the three-tier token layering.

**Assumes (platform conventions in scope)**

- [Component-first UI system](/docs/pattern-library/component-system) — UI records are built from the layered component system (component-first).


---

_Machine-readable record: `tonal-elevation` in `pattern-library/registry.json`._
