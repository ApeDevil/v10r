---
title: "Responsive sidebar"
description: "Implements an asymmetric responsive sidebar — a persistent hover-expanding rail on desktop and an off-canvas thumb-accessible drawer on mobile, triggered by a…"
category: "App Shell & Navigation"
---

# Responsive sidebar

> Generated from `pattern-library/registry.json` — change it there and run `bun run patterns:build`.

**Kind:** pattern — build it in the target project

**Category:** App Shell & Navigation · **Tier:** deep · **Maturity (derived):** implemented (health: 2 invalid-observation · 1 unverified-showcase) · 0/4 invariants verified · **Risk:** low — structural pattern, no external services

Implements an asymmetric responsive sidebar — a persistent hover-expanding rail on desktop and an off-canvas thumb-accessible drawer on mobile, triggered by a FAB.

**When to use:** Reach for it when adapting primary navigation to different viewport sizes or adjusting sidebar width/expand behavior.

**Capabilities:** responsive sidebar · rail navigation · mobile drawer

[Explore its composition, dependencies, evidence and adoption plan](/ontology/responsive-sidebar)

**Needs:** v10r's implementation uses service-worker

## Avoid when

- Fewer than about five destinations: a visible row of links costs no extra tap

## Alternatives

- **Tab bar at the bottom** — prefer when a phone app has three to five equal destinations

## Docs

- [docs/blueprint/app-shell/sidebar.md](/docs/blueprint/app-shell/sidebar) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/app-shell/sidebar.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/app-shell/sidebar.md))

## Code

- `src/lib/components/shell/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/components/shell) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/components/shell))
- `src/lib/state/sidebar.svelte.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/state/sidebar.svelte.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/state/sidebar.svelte.ts))
- `src/lib/state/sidebar-width.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/state/sidebar-width.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/state/sidebar-width.ts))
- `src/app.html` — The inline copy of the size formula ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/app.html) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/app.html))

## Evidence

_What each check covers and its current result (generated ledger)._

- browser-test `tests/browser/frontend-contracts.spec.ts` (1 selected test group) — invalid observation · covers drawer-yields · claims: The mobile drawer yields to a dialog opened from it ([GitHub](https://github.com/ApeDevil/v10r/blob/main/tests/browser/frontend-contracts.spec.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/tests/browser/frontend-contracts.spec.ts))
- unit-test `src/lib/state/sidebar-width.test.ts` (1 selected test group) — invalid observation · covers first-paint-width, bad-width-ignored · claims: The width drawn before hydration is the width the hydrated shell sets ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/state/sidebar-width.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/state/sidebar-width.test.ts))

## Proof

- [`/showcases/shell/sidebar`](/showcases/shell/sidebar)

## Invariants

- `first-paint-width` [not verified] The width drawn before the script runs is the width the running shell sets, for every width a visitor can choose.
- `bad-width-ignored` [not verified] A stored width that is not a whole number in range counts as none.
- `drawer-yields` [not verified] The phone drawer gives way to a dialog opened from it, and focus comes back when the dialog closes.
- `pinned-stays-open` [not verified] A pinned sidebar does not collapse when the pointer or the focus leaves it.

## Emulation notes

- Keep the width in a cookie, not in localStorage: the server and the inline script both have to read it. It is a device setting; a width that suits a monitor does not suit a laptop.
- The size formula exists twice, in the module and in the inline script. The test that evaluates one against the other is what keeps the copy honest.
- Hover opens the rail only where a mouse hovers. On a tablet the same rail opens by a tap.
- Put the drawer’s button at the bottom of the phone screen, inside the safe area; the top left corner is the hardest place for a thumb.

## Relationships

**Applies (principles to review the work against)**

- [Design philosophy & three-tier theming](/docs/pattern-library/design-philosophy) — Visual design decisions and new tokens in these records follow its content-first, accessibility-driven principles and the three-tier token layering.

**Assumes (platform conventions in scope)**

- [Component-first UI system](/docs/pattern-library/component-system) — UI records are built from the layered component system (component-first).

**Part of**

- [Shell layout](/docs/pattern-library/app-shell-layout) (required)


---

_Machine-readable record: `responsive-sidebar` in `pattern-library/registry.json`._
