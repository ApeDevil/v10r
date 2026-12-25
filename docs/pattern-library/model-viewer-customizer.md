---
title: "Full-screen model viewer and customizer"
description: "A full-screen model viewer and GLTF customizer (materials, parts, morph targets, presets) that resets the app layout while open."
category: "3D"
---

# Full-screen model viewer and customizer

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** 3D · **Tier:** light · **Maturity (derived):** demonstrated (health: 1 unverified-showcase) · **Risk:** low — frontend only

A full-screen model viewer and GLTF customizer (materials, parts, morph targets, presets) that resets the app layout while open.

**When to use:** Use when a 3D showcase needs an immersive, full-screen viewer with live material or part customization.

**Capabilities:** material customization · morph-target presets · layout reset

[Explore its composition, dependencies, evidence and adoption plan](/ontology/model-viewer-customizer)

## Avoid when

- Parts are added, removed or connected by the user: use product-connection-engine

## Alternatives

- **The model-viewer web component** — prefer when switching the material variants a glTF already declares is all that is needed

## Docs

- [docs/blueprint/3d/3d-integration.md](/docs/blueprint/3d/3d-integration) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/3d/3d-integration.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/3d/3d-integration.md))

## Code

- `src/lib/components/3d/customizer/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/components/3d/customizer) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/components/3d/customizer))
- `src/lib/components/3d/ViewerScene.svelte` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/3d/ViewerScene.svelte) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/3d/ViewerScene.svelte))
- `src/lib/3d/material-customizer.ts` — Material variants and part colours over cached glTF materials, independent of Svelte. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/3d/material-customizer.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/3d/material-customizer.ts))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- browser-test `tests/browser/viewer-lifecycle.spec.ts` (1 selected test group) — supports claims only (passed, current; covers no invariant) · claims: Opening viewers again and again leaves the gallery its pictures; one closed before its model arrives raises nothing. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/tests/browser/viewer-lifecycle.spec.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/tests/browser/viewer-lifecycle.spec.ts))
- unit-test `src/lib/3d/material-customizer.test.ts` — supports claims only (passed, current; covers no invariant) · claims: The variant chosen last wins whatever order materials load in, colours change only the viewer's own copies, and leaving a choice restores each authored material, unnamed ones included. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/3d/material-customizer.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/3d/material-customizer.test.ts))
- unit-test `src/lib/3d/parts.test.ts` (3 selected test groups) — supports claims only (passed, current; covers no invariant) · claims: glTF mesh names, split primitives included, map to logical parts, and a part that matches no mesh is reported once. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/3d/parts.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/3d/parts.test.ts))

## Proof

- `/showcases/3d/[model]` (app route, no showcase)

## Relationships

**Builds on (must be available; the target’s own equivalent satisfies it)**

- [Threlte integration](/docs/pattern-library/threlte-integration) — The viewer and customizer render through the Threlte integration with SSR off.

**Applies (principles to review the work against)**

- [Design philosophy & three-tier theming](/docs/pattern-library/design-philosophy) — Visual design decisions and new tokens in these records follow its content-first, accessibility-driven principles and the three-tier token layering.

**Assumes (platform conventions in scope)**

- [Component-first UI system](/docs/pattern-library/component-system) — UI records are built from the layered component system (component-first); they assume it rather than build it.


---

_Machine-readable record: `model-viewer-customizer` in `pattern-library/registry.json`._
