---
title: "Design tokens"
description: "Centralizes breakpoints, fluid typography/spacing clamp() scales and z-index names in one tokens.ts file the UnoCSS theme consumes; per-theme values live in…"
category: "UI Components & Design System"
---

# Design tokens

> Generated from `pattern-library/registry.json` — change it there and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation._

**Kind:** pattern — build it in the target project

**Category:** UI Components & Design System · **Tier:** light · **Maturity (derived):** demonstrated · **Risk:** low — frontend styling only

Centralizes breakpoints, fluid typography/spacing clamp() scales and z-index names in one tokens.ts file the UnoCSS theme consumes; per-theme values live in app.css variables.

**When to use:** Reach for this when adding or changing a spacing, breakpoint, typography, or stacking-order value that should be shared across the app.

**Capabilities:** design tokens · fluid scale · typography scale

[Explore its composition, dependencies, evidence and adoption plan](/ontology/design-tokens)

## Alternatives

- **The Design Tokens Community Group JSON format** — prefer when tokens are exchanged with design tools or other platforms; its dimensions take px or rem, not clamp()

## Docs

- [docs/blueprint/design/tokens.md](/docs/blueprint/design/tokens) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/design/tokens.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/design/tokens.md))
- [docs/stack/ui/unocss.md](/docs/stack/unocss) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/stack/ui/unocss.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/stack/ui/unocss.md))

## Code

- `src/lib/styles/tokens.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/styles/tokens.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/styles/tokens.ts))
- `uno.config.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/uno.config.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/uno.config.ts))
- `src/lib/components/primitives/typography/` — Typography — Typography primitive components applying the design system's fluid type scale and heading/body/UI/code character rules. Use for any heading, body, or code text that should follow the app's typographic scale instead of raw HTML tags. ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/components/primitives/typography) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/components/primitives/typography))
- `src/app.css` — Holds the values tokens.ts references; copy both ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/app.css) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/app.css))

## Evidence

_What each check covers and its current result (generated ledger)._

- browser-test `tests/browser/ui-showcases.spec.ts` (3 selected test groups) — supports claims only (passed, current; covers no invariant) · claims: Swatches and type samples draw the token they print. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/tests/browser/ui-showcases.spec.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/tests/browser/ui-showcases.spec.ts))
- unit-test `src/lib/styles/tokens.test.ts` — supports claims only (passed, current; covers no invariant) · claims: Every fluid size has a rem term and a maximum within 2.5 times its minimum; every named layer resolves to a number, with panel, overlay, modal and tooltip in order. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/styles/tokens.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/styles/tokens.test.ts))
- unit-test `src/lib/color-token.gate.test.ts` (1 selected test group) — supports claims only (passed, current; covers no invariant) · claims: A colour literal in source fails unless it is a listed data source or exception. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/color-token.gate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/color-token.gate.test.ts))

## Proof

- [`/showcases/ui/tokens`](/showcases/ui/tokens)
- [`/showcases/ui/typography`](/showcases/ui/typography) — Typography

## Relationships

**Applies (principles to review the work against)**

- [Design philosophy & three-tier theming](/docs/pattern-library/design-philosophy) — Visual design decisions and new tokens in these records follow its content-first, accessibility-driven principles and the three-tier token layering.

**Assumes (platform conventions in scope)**

- [Component-first UI system](/docs/pattern-library/component-system) — UI records are built from the layered component system (component-first).


---

_Machine-readable record: `design-tokens` in `pattern-library/registry.json`._
