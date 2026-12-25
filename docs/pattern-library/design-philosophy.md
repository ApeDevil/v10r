---
title: "Design philosophy & three-tier theming"
description: "Five content-first, accessibility-driven design principles paired with a three-tier token system (primitives → semantic tokens → component usage) flowing from…"
category: "UI Components & Design System"
---

# Design philosophy & three-tier theming

> Generated from `pattern-library/registry.json` — change it there and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation._

**Kind:** principle — apply it to the work; it builds nothing and is never a step to build first

**Category:** UI Components & Design System · **Tier:** light · **Maturity (derived):** demonstrated (health: 1 unverified-showcase) · **Risk:** low — documentation/convention only

Five content-first, accessibility-driven design principles paired with a three-tier token system (primitives → semantic tokens → component usage) flowing from src/app.css through tokens.ts into UnoCSS.

**When to use:** Read before making a visual design decision or introducing a new design token, to keep it aligned with the system's principles and token layering.

**Capabilities:** design principles · token layering

[Explore its composition, dependencies, evidence and adoption plan](/ontology/design-philosophy)

## Avoid when

- A project with its own brand system — take the principles, not the palette

## Docs

- `docs/blueprint/design/README.md` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/design/README.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/design/README.md))

## Code

- `src/app.css` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/app.css) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/app.css))
- `src/lib/styles/tokens.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/styles/tokens.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/styles/tokens.ts))

## Evidence

_What each check covers and its current result (generated ledger)._

- browser-test `tests/browser/ui-showcases.spec.ts` (1 selected test group) — supports claims only (passed, current; covers no invariant) · claims: Colour tokens keep their names and change value with the theme. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/tests/browser/ui-showcases.spec.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/tests/browser/ui-showcases.spec.ts))
- unit-test `src/lib/styles/text-contrast.test.ts` — supports claims only (passed, current; covers no invariant) · claims: In every shipped palette and both themes, body, heading, foreground and muted text reach 4.5:1 on every surface, and field borders reach 3:1. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/styles/text-contrast.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/styles/text-contrast.test.ts))

## Proof

- [`/showcases/ui/tokens`](/showcases/ui/tokens)
- [`/showcases/shell/style`](/showcases/shell/style)

---

_Machine-readable record: `design-philosophy` in `pattern-library/registry.json`._
