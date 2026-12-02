---
title: "Shell layout"
description: "Defines the app shell's structural layout — a collapsible sidebar for primary navigation, a main content area, and a persistent footer, with no global header."
category: "App Shell & Navigation"
---

# Shell layout

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** App Shell & Navigation · **Tier:** light · **Maturity (derived):** implemented (health: 1 unverified-showcase) · **Risk:** low — structural pattern, no external services

Defines the app shell's structural layout — a collapsible sidebar for primary navigation, a main content area, and a persistent footer, with no global header.

**When to use:** Reach for it when building or modifying the top-level app shell wrapper or its breakpoint/z-index behavior.

**Capabilities:** shell layout · sidebar-first navigation

[Explore its composition, dependencies, evidence and adoption plan](/docs/pattern-library/explorer?id=app-shell-layout)

## Docs

- [docs/blueprint/app-shell/layout.md](/docs/blueprint/app-shell/layout) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/app-shell/layout.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/app-shell/layout.md))

## Code

- `src/lib/components/shell/AppShell.svelte` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/shell/AppShell.svelte) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/shell/AppShell.svelte))

## Proof

- [`/showcases/shell`](/showcases/shell)

## Relationships

**Composes (constituents of its solution)**

- [Responsive sidebar](/docs/pattern-library/responsive-sidebar) — required: The collapsible sidebar is the shell’s primary navigation.
- [Page header](/docs/pattern-library/page-header) — required: With no global header, page-specific chrome lives in a per-page header inside the main area.
- [Navigation structure & progressive disclosure](/docs/pattern-library/navigation-structure) — optional when sections have subpages worth revealing progressively: Compound split buttons reveal subpages from the sidebar items; flat items work without them.

**Applies (principles to review the work against)**

- [Design philosophy & three-tier theming](/docs/pattern-library/design-philosophy) — Visual design decisions and new tokens in these records follow its content-first, accessibility-driven principles and the three-tier token layering.

**Assumes (platform conventions in scope)**

- [Component-first UI system](/docs/pattern-library/component-system) — UI records are built from the layered component system (component-first); they assume it rather than build it.


---

_Machine-readable record: `app-shell-layout` in `pattern-library/registry.json`._
