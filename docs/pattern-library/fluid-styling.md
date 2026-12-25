---
title: "Fluid responsive styling"
description: "A UnoCSS-driven mobile-first strategy combining clamp()-based fluid typography/spacing, media-query breakpoints for page layout, and container queries for…"
category: "UI Components & Design System"
---

# Fluid responsive styling

> Generated from `pattern-library/registry.json` — change it there and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation._

**Kind:** pattern — build it in the target project

**Category:** UI Components & Design System · **Tier:** light · **Maturity (derived):** demonstrated · **Risk:** low — frontend only

A UnoCSS-driven mobile-first strategy combining clamp()-based fluid typography/spacing, media-query breakpoints for page layout, and container queries for self-contained component responsiveness.

**When to use:** Apply when a component or page needs to scale smoothly across viewport sizes or respond to its own container rather than the viewport.

**Capabilities:** fluid typography · container queries

[Explore its composition, dependencies, evidence and adoption plan](/ontology/fluid-styling)

## Avoid when

- Dense tools where text must stay one size as panes resize

## Docs

- [docs/blueprint/design/styling.md](/docs/blueprint/design/styling) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/design/styling.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/design/styling.md))
- [docs/stack/ui/unocss.md](/docs/stack/unocss) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/stack/ui/unocss.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/stack/ui/unocss.md))

## Code

- `uno.config.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/uno.config.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/uno.config.ts))
- `src/lib/styles/tokens.ts` — The clamp() scales ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/styles/tokens.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/styles/tokens.ts))

## Evidence

_What each check covers and its current result (generated ledger)._

- browser-test `tests/browser/ui-showcases.spec.ts` (1 selected test group) — supports claims only (passed, current; covers no invariant) · claims: Headings shrink from 1440 to 390 px, keep their order and never overflow the page. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/tests/browser/ui-showcases.spec.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/tests/browser/ui-showcases.spec.ts))
- unit-test `src/lib/styles/tokens.test.ts` (1 selected test group) — supports claims only (passed, current; covers no invariant) · claims: Every fluid type size has a rem term and a maximum within 2.5 times its minimum. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/styles/tokens.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/styles/tokens.test.ts))

## Proof

- [`/showcases/ui/typography`](/showcases/ui/typography) — Fluid type scale demo

## Relationships

**Applies (principles to review the work against)**

- [Design philosophy & three-tier theming](/docs/pattern-library/design-philosophy) — Visual design decisions and new tokens in these records follow its content-first, accessibility-driven principles and the three-tier token layering.


---

_Machine-readable record: `fluid-styling` in `pattern-library/registry.json`._
