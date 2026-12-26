---
title: "Visitor style resolution"
description: "Per-visitor palette, typography and radius resolution: a randomizer over pre-validated, WCAG-compliant sets, a manual picker and optional saved custom…"
category: "App Shell & Navigation"
---

# Visitor style resolution

> Generated from `pattern-library/registry.json` — change it there and run `bun run patterns:build`.

**Kind:** pattern — build it in the target project

**Category:** App Shell & Navigation · **Tier:** deep · **Maturity (derived):** demonstrated (health: 4 unverified-showcase) · 0/4 invariants verified, 3 partial · **Risk:** low — cosmetic per-visitor theming, no sensitive data involved

Per-visitor palette, typography and radius resolution: a randomizer over pre-validated, WCAG-compliant sets, a manual picker and optional saved custom palettes, kept orthogonal to the dark/light theme and deliberately without a site-wide brand lock.

**When to use:** Use when a visitor's own style preference should drive theming instead of a fixed site-wide brand, or when playground surfaces benefit from memorable visual variation without harming accessibility.

**Capabilities:** style resolution · custom palettes · randomizer · style randomization · palette selection · light and dark theme

[Explore its composition, dependencies, evidence and adoption plan](/ontology/visitor-style-resolution)

**Needs:** v10r's implementation uses relational-db

## Avoid when

- The brand must look the same to every visitor

## Alternatives

- **Light and dark only, from prefers-color-scheme** — prefer when visitors need comfort, not variety

## Docs

- [docs/blueprint/visual-identity-architecture.md](/docs/blueprint/visual-identity-architecture) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/visual-identity-architecture.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/visual-identity-architecture.md))
- [docs/blueprint/app-shell/settings.md](/docs/blueprint/app-shell/settings) — Settings page — A settings hub page covering appearance (theme cookie), language, privacy toggles, and accessibility preferences, backed by a load/save form action. Reach for it when adding a new user-configurable preference or feature toggle to the account settings hub. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/app-shell/settings.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/app-shell/settings.md))
- [docs/foundation/style.md](/docs/foundation/style) — Style randomizer — Randomizes decorative styling (typography pairing and color palette) on each visit from pre-validated, WCAG-compliant sets, kept orthogonal to the user's dark/light theme choice. Reach for it when building playground or showcase surfaces that benefit from memorable visual variation without harming accessibility. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/foundation/style.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/foundation/style.md))

## Code

- `src/lib/server/style/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/server/style) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/server/style))
- `src/lib/components/style/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/components/style) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/components/style))
- `src/lib/state/theme.svelte.ts` — Settings page ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/state/theme.svelte.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/state/theme.svelte.ts))
- `src/lib/styles/random/` — Style randomizer ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/styles/random) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/styles/random))
- `src/lib/components/primitives/decorative/` — Decorative ornaments and backgrounds — Decorative primitive components (ornaments, backgrounds) used by the style-randomization system to vary visual flourish without affecting core UI predictability. Use when adding non-functional visual flourish (ornaments, decorative backgrounds) that should stay orthogonal to theme and layout choices. ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/components/primitives/decorative) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/components/primitives/decorative))
- `src/lib/state/style.svelte.ts` — The picked style in the browser ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/state/style.svelte.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/state/style.svelte.ts))
- `src/app.html` — Sets theme and style before the first paint ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/app.html) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/app.html))

## Evidence

_What each check covers and its current result (generated ledger)._

- browser-test `tests/browser/ui-showcases.spec.ts` (1 selected test group) — supports claims only (passed, current; covers no invariant) · claims: Ornaments take the primary colour of the visitor's palette. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/tests/browser/ui-showcases.spec.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/tests/browser/ui-showcases.spec.ts))
- unit-test `src/lib/state/device-shell.test.ts` (1 selected test group) — partially verifies (passed, current) · covers registered-styles-only (partly), file-page-matches-server (partly) · claims: A static page resolves theme, width and style from the cookies the server reads ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/state/device-shell.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/state/device-shell.test.ts))
- unit-test `src/lib/styles/random/style-config.test.ts` (1 selected test group) — partially verifies (passed, current) · covers one-choice-one-change (partly) · claims: Changing one style dimension leaves the others alone ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/styles/random/style-config.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/styles/random/style-config.test.ts))

## Proof

- [`/showcases/shell/style`](/showcases/shell/style)
- [`/account/settings`](/account/settings) (app route, no showcase) — Settings page
- [`/showcases/ui/decorative`](/showcases/ui/decorative) — Decorative ornaments and backgrounds
- [`/showcases/ui/decorative/backgrounds`](/showcases/ui/decorative/backgrounds)
- [`/showcases/ui/decorative/ornaments`](/showcases/ui/decorative/ornaments)

## Invariants

- `one-choice-one-change` [partially verified] Changing the palette, the type or the corners leaves the other choices alone, and none of them touches light or dark.
- `registered-styles-only` [partially verified] A random pick comes from the registered, checked sets and from nothing else.
- `file-page-matches-server` [partially verified] A page served as a file resolves theme and style from the same cookies the server reads.
- `theme-before-paint` [not verified] Light or dark is set before the first paint; “system” follows the device while the page is open.

## Emulation notes

- Only light and dark needed? Take the theme part alone: three modes (light, dark, system), a cookie, one class on the root element set by an inline script, and colours as custom properties.
- Set the class in the document head. Set by the running app, every dark reader gets a white flash.
- Name colours by role (surface, text, primary) and define each role for both themes. A component that names a colour is wrong in one of them.
- Set color-scheme together with the class, or scrollbars and form controls stay light.
- Clean a visitor’s own palette against a list of allowed names and a strict colour format before it reaches a style element.

## Relationships

**Applies (principles to review the work against)**

- [Design philosophy & three-tier theming](/docs/pattern-library/design-philosophy) — Visual design decisions and new tokens in these records follow its content-first, accessibility-driven principles and the three-tier token layering.

**Assumes (platform conventions in scope)**

- [Multi-client core](/docs/pattern-library/multi-client-core) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs).
- [Component-first UI system](/docs/pattern-library/component-system) — UI records are built from the layered component system (component-first).


---

_Machine-readable record: `visitor-style-resolution` in `pattern-library/registry.json`._
