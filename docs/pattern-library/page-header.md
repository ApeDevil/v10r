---
title: "Page header"
description: "A per-page header component (breadcrumbs, title, actions) rendered inside the main content area instead of a global header, keeping page-specific chrome…"
category: "App Shell & Navigation"
---

# Page header

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** App Shell & Navigation · **Tier:** light · **Maturity (derived):** demonstrated (health: 1 unverified-showcase) · **Risk:** low — structural pattern, no external services

A per-page header component (breadcrumbs, title, actions) rendered inside the main content area instead of a global header, keeping page-specific chrome scoped and its text escaped.

**When to use:** Reach for it when a page needs a title, breadcrumbs, or action buttons without adding a site-wide header.

**Capabilities:** page header · breadcrumbs

[Explore its composition, dependencies, evidence and adoption plan](/ontology/page-header)

## Avoid when

- A page whose content already starts with its own h1

## Docs

- [docs/blueprint/app-shell/page-header.md](/docs/blueprint/app-shell/page-header) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/app-shell/page-header.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/app-shell/page-header.md))

## Code

- `src/lib/components/composites/page-header/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/components/composites/page-header) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/components/composites/page-header))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/components/composites/page-header/page-header.render.test.ts` (1 selected test group) — supports claims only (passed, current; covers no invariant) · claims: Titles and labels render as text; only the last breadcrumb is the current page ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/composites/page-header/page-header.render.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/composites/page-header/page-header.render.test.ts))

## Proof

- [`/showcases/shell`](/showcases/shell) — The shell showcase demonstrates the page chrome PageHeader anchors

## Relationships

**Applies (principles to review the work against)**

- [Design philosophy & three-tier theming](/docs/pattern-library/design-philosophy) — Visual design decisions and new tokens in these records follow its content-first, accessibility-driven principles and the three-tier token layering.

**Assumes (platform conventions in scope)**

- [Component-first UI system](/docs/pattern-library/component-system) — UI records are built from the layered component system (component-first); they assume it rather than build it.

**Part of**

- [Shell layout](/docs/pattern-library/app-shell-layout) (required)


---

_Machine-readable record: `page-header` in `pattern-library/registry.json`._
