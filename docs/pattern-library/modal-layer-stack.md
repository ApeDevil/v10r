---
title: "Modals & layer stack"
description: "One shared stack for dialogs, menus and other overlays: Escape closes only the topmost open layer, focus returns to what opened it, and the layers below stay…"
category: "App Shell & Navigation"
---

# Modals & layer stack

> Generated from `pattern-library/registry.json` — change it there and run `bun run patterns:build`.

**Kind:** pattern — build it in the target project

**Category:** App Shell & Navigation · **Tier:** deep · **Maturity (derived):** demonstrated (health: 1 unverified-showcase) · 2/4 invariants verified, 2 partial · **Risk:** low — structural pattern, no external services

One shared stack for dialogs, menus and other overlays: Escape closes only the topmost open layer, focus returns to what opened it, and the layers below stay open until they are on top (quick search, shortcuts help, session expiry).

**When to use:** Reach for it when opening a new modal that must coexist with, or stack above, other overlays.

**Capabilities:** modal stack · overlay management

[Explore its composition, dependencies, evidence and adoption plan](/ontology/modal-layer-stack)

## Avoid when

- One dialog at a time from one library: its own Escape handling is enough

## Alternatives

- **Native dialog element with showModal()** — prefer when the browser top layer is enough and no hand-rolled layer has to know its place

## Docs

- [docs/blueprint/app-shell/shell-state.md](/docs/blueprint/app-shell/shell-state) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/app-shell/shell-state.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/app-shell/shell-state.md))

## Code

- `src/lib/state/modals.svelte.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/state/modals.svelte.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/state/modals.svelte.ts))
- `src/lib/components/primitives/dialog/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/components/primitives/dialog) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/components/primitives/dialog))
- `src/lib/state/layer-stack.svelte.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/state/layer-stack.svelte.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/state/layer-stack.svelte.ts))
- `src/lib/state/layer-stack.svelte.test.ts` — Every ordering rule as an example ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/state/layer-stack.svelte.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/state/layer-stack.svelte.test.ts))

## Evidence

_What each check covers and its current result (generated ledger)._

- unit-test `src/lib/state/layer-stack.svelte.test.ts` (1 selected test group) — verifies (passed, current) · covers top-layer-only (partly), own-menus-do-not-cover · claims: Only the top layer is dismissed, and a layer does not yield to one it opened ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/state/layer-stack.svelte.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/state/layer-stack.svelte.test.ts))
- unit-test `src/lib/state/modals.svelte.test.ts` (1 selected test group) — verifies (passed, current) · covers one-app-dialog · claims: Opening one app-level dialog replaces another, and the replaced one cannot close it ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/state/modals.svelte.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/state/modals.svelte.test.ts))
- browser-test `tests/browser/frontend-contracts.spec.ts` (1 selected test group) — partially verifies (passed, current) · covers top-layer-only (partly), focus-returns (partly) · claims: Escape closes the dialog and focus returns to its trigger ([GitHub](https://github.com/ApeDevil/v10r/blob/main/tests/browser/frontend-contracts.spec.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/tests/browser/frontend-contracts.spec.ts))

## Proof

- [`/showcases/shell/modals`](/showcases/shell/modals)

## Invariants

- `top-layer-only` [partially verified] One Escape or outside click closes only the layer that was on top when the key or button went down.
- `own-menus-do-not-cover` [verified] A layer does not give way to one opened from inside it, however deep.
- `one-app-dialog` [verified] Of the app-wide dialogs at most one is open, and one that was replaced cannot close its replacement.
- `focus-returns` [partially verified] Closing a dialog returns the focus to what opened it.

## Emulation notes

- Record the top layer in the capture phase of keydown and pointerdown. A library layer may already have closed itself when your own handler runs, and then the layer below looks like the top.
- Remember who opened a layer when it opens. Walking the chain later fails once the layer in the middle has closed.
- Do not register tooltips, toasts or a consent banner: they are not layers a visitor closes with Escape.
- One stack per browser tab, as a module singleton, because portals leave the component tree. It holds no visitor data, so the server may load the module.

## Relationships

**Applies (principles to review the work against)**

- [Design philosophy & three-tier theming](/docs/pattern-library/design-philosophy) — Visual design decisions and new tokens in these records follow its content-first, accessibility-driven principles and the three-tier token layering.

**Assumes (platform conventions in scope)**

- [Component-first UI system](/docs/pattern-library/component-system) — UI records are built from the layered component system (component-first).

**Built on by**

- [Keyboard shortcuts registry + help modal](/docs/pattern-library/keyboard-shortcuts)


---

_Machine-readable record: `modal-layer-stack` in `pattern-library/registry.json`._
