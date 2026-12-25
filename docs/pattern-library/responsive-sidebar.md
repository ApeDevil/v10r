---
title: "Responsive sidebar"
description: "Implements an asymmetric responsive sidebar — a persistent hover-expanding rail on desktop and an off-canvas thumb-accessible drawer on mobile, triggered by a…"
category: "App Shell & Navigation"
---

# Responsive sidebar

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** App Shell & Navigation · **Tier:** light · **Maturity (derived):** demonstrated (health: 1 unverified-showcase) · **Risk:** low — structural pattern, no external services

Implements an asymmetric responsive sidebar — a persistent hover-expanding rail on desktop and an off-canvas thumb-accessible drawer on mobile, triggered by a FAB.

**When to use:** Reach for it when adapting primary navigation to different viewport sizes or adjusting sidebar width/expand behavior.

**Capabilities:** responsive sidebar · rail navigation · mobile drawer

[Explore its composition, dependencies, evidence and adoption plan](/ontology/responsive-sidebar)

**Needs:** v10r's implementation uses service-worker

## Avoid when

- Fewer than about five destinations: a visible row of links costs no extra tap

## Docs

- [docs/blueprint/app-shell/sidebar.md](/docs/blueprint/app-shell/sidebar) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/app-shell/sidebar.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/app-shell/sidebar.md))

## Code

- `src/lib/components/shell/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/components/shell) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/components/shell))
- `src/lib/state/sidebar.svelte.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/state/sidebar.svelte.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/state/sidebar.svelte.ts))
- `src/lib/state/sidebar-width.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/state/sidebar-width.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/state/sidebar-width.ts))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- browser-test `tests/browser/frontend-contracts.spec.ts` (1 selected test group) — supports claims only (passed, current; covers no invariant) · claims: The mobile drawer yields to a dialog opened from it ([GitHub](https://github.com/ApeDevil/v10r/blob/main/tests/browser/frontend-contracts.spec.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/tests/browser/frontend-contracts.spec.ts))
- unit-test `src/lib/state/sidebar-width.test.ts` (1 selected test group) — supports claims only (passed, current; covers no invariant) · claims: The width drawn before hydration is the width the hydrated shell sets ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/state/sidebar-width.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/state/sidebar-width.test.ts))

## Proof

- [`/showcases/shell/sidebar`](/showcases/shell/sidebar)

## Relationships

**Applies (principles to review the work against)**

- [Design philosophy & three-tier theming](/docs/pattern-library/design-philosophy) — Visual design decisions and new tokens in these records follow its content-first, accessibility-driven principles and the three-tier token layering.

**Assumes (platform conventions in scope)**

- [Component-first UI system](/docs/pattern-library/component-system) — UI records are built from the layered component system (component-first); they assume it rather than build it.

**Part of**

- [Shell layout](/docs/pattern-library/app-shell-layout) (required)


---

_Machine-readable record: `responsive-sidebar` in `pattern-library/registry.json`._
