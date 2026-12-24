---
title: "Navigation structure & progressive disclosure"
description: "Nav items whose main click always navigates, while subpages or section anchors are revealed progressively: a hover flyout on desktop, a chevron on mobile."
category: "App Shell & Navigation"
---

# Navigation structure & progressive disclosure

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** App Shell & Navigation · **Tier:** light · **Maturity (derived):** demonstrated (health: 1 unverified-showcase) · **Risk:** low — structural pattern, no external services

Nav items whose main click always navigates, while subpages or section anchors are revealed progressively: a hover flyout on desktop, a chevron on mobile.

**When to use:** Reach for it when adding a new top-level navigation item or deciding how its children should be disclosed.

**Capabilities:** progressive disclosure · nav hierarchy

[Explore its composition, dependencies, evidence and adoption plan](/ontology/navigation-structure)

## Avoid when

- Actions rather than destinations: use a menu, these are links

## Docs

- [docs/blueprint/app-shell/navigation.md](/docs/blueprint/app-shell/navigation) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/app-shell/navigation.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/app-shell/navigation.md))

## Code

- `src/lib/nav/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/nav) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/nav))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/nav/routes.gate.test.ts` (1 selected test group) — supports claims only (passed, current; covers no invariant) · claims: Every account and admin page is reachable from the navigation registry ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/nav/routes.gate.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/nav/routes.gate.test.ts))

## Proof

- [`/showcases/shell/sidebar`](/showcases/shell/sidebar)

## Relationships

**Applies (principles to review the work against)**

- [Explosive Discovery — nested depth for dense menus and pages](/docs/pattern-library/explosive-discovery) — Menus, toolbars and command surfaces that offer many actions are reviewed against it (directions that narrow intent, an expert path beside every discovery path); latent cards apply it at the scale of one card.

**Part of**

- [Shell layout](/docs/pattern-library/app-shell-layout) (optional)


---

_Machine-readable record: `navigation-structure` in `pattern-library/registry.json`._
