---
title: "Shell layout"
description: "Defines the app shell's structural layout — a collapsible sidebar for primary navigation, a main content area, and a persistent footer, with no global header."
category: "App Shell & Navigation"
---

# Shell layout

> Generated from `pattern-library/registry.json` — change it there and run `bun run patterns:build`.

**Kind:** pattern — build it in the target project

**Category:** App Shell & Navigation · **Tier:** deep · **Maturity (derived):** implemented (health: 1 invalid-observation · 1 unverified-showcase) · 0/3 invariants verified · **Risk:** low — structural pattern, no external services

Defines the app shell's structural layout — a collapsible sidebar for primary navigation, a main content area, and a persistent footer, with no global header.

**When to use:** Reach for it when building or modifying the top-level app shell wrapper or its breakpoint/z-index behavior.

**Capabilities:** shell layout · sidebar-first navigation

[Explore its composition, dependencies, evidence and adoption plan](/ontology/app-shell-layout)

## Avoid when

- A content site with a handful of pages: a plain top navigation needs no rail, drawer or shell state

## Alternatives

- **Top bar with a few links** — prefer when there are at most five destinations and they fit in one row

## Docs

- [docs/blueprint/app-shell/layout.md](/docs/blueprint/app-shell/layout) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/app-shell/layout.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/app-shell/layout.md))

## Code

- `src/lib/components/shell/AppShell.svelte` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/shell/AppShell.svelte) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/shell/AppShell.svelte))
- `src/lib/state/sidebar.svelte.ts` — Rail, drawer and pinned state, kept across visits ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/state/sidebar.svelte.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/state/sidebar.svelte.ts))
- `src/app.html` — Restores the sidebar before first paint ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/app.html) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/app.html))
- `src/lib/components/shell/Sidebar.svelte` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/shell/Sidebar.svelte) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/shell/Sidebar.svelte))
- `src/lib/state/sidebar-restore.test.ts` — Runs the inline step as written ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/state/sidebar-restore.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/state/sidebar-restore.test.ts))

## Evidence

_What each check covers and its current result (generated ledger)._

- unit-test `src/lib/state/sidebar-restore.test.ts` (1 selected test group) — invalid observation · covers open-sidebar-reserved (partly), reserve-lifts-once · claims: A stored open sidebar is reserved before hydration ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/state/sidebar-restore.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/state/sidebar-restore.test.ts))

## Proof

- [`/showcases/shell`](/showcases/shell)

## Invariants

- `open-sidebar-reserved` [not verified] A sidebar the visitor left open has its space before the first paint, so the page does not jump when the script starts.
- `reserve-lifts-once` [not verified] The reserve is lifted once, by the first style the running shell writes, and is never set for a visitor without a stored open sidebar.
- `one-main-with-skip-link` [not verified] A page has one main landmark, and the first thing the keyboard reaches is a link to it.

## Emulation notes

- The restore step is a few lines of inline script in the document head. Anything later, a module included, runs after the first paint.
- Name the layers (sidebar, drawer, dialog, toast) as tokens in one place. Loose z-index numbers end in a race.
- Use 100dvh for the shell height; 100vh hides the footer behind a phone’s address bar.
- Mount the shell once per layout group and clean up its timers when it goes: a visitor who switches groups otherwise collects them.

## Relationships

**Composes (constituents of its solution)**

- [Responsive sidebar](/docs/pattern-library/responsive-sidebar) — required: The collapsible sidebar is the shell’s primary navigation.
- [Page header](/docs/pattern-library/page-header) — required: With no global header, page-specific chrome lives in a per-page header inside the main area.
- [Navigation structure & progressive disclosure](/docs/pattern-library/navigation-structure) — optional when sections have subpages worth revealing progressively: Compound split buttons reveal subpages from the sidebar items; flat items work without them.

**Applies (principles to review the work against)**

- [Design philosophy & three-tier theming](/docs/pattern-library/design-philosophy) — Visual design decisions and new tokens in these records follow its content-first, accessibility-driven principles and the three-tier token layering.

**Assumes (platform conventions in scope)**

- [Component-first UI system](/docs/pattern-library/component-system) — UI records are built from the layered component system (component-first).


---

_Machine-readable record: `app-shell-layout` in `pattern-library/registry.json`._
