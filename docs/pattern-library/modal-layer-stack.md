---
title: "Modals & layer stack"
description: "One shared stack for dialogs, menus and other overlays: Escape closes only the topmost open layer, focus returns to what opened it, and the layers below stay…"
category: "App Shell & Navigation"
---

# Modals & layer stack

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** App Shell & Navigation · **Tier:** light · **Maturity (derived):** demonstrated (health: 1 unverified-showcase) · **Risk:** low — structural pattern, no external services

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

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/state/layer-stack.svelte.test.ts` (1 selected test group) — supports claims only (passed, current; covers no invariant) · claims: Only the top layer is dismissed, and a layer does not yield to one it opened ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/state/layer-stack.svelte.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/state/layer-stack.svelte.test.ts))
- unit-test `src/lib/state/modals.svelte.test.ts` (1 selected test group) — supports claims only (passed, current; covers no invariant) · claims: Opening one app-level dialog replaces another, and the replaced one cannot close it ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/state/modals.svelte.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/state/modals.svelte.test.ts))
- browser-test `tests/browser/frontend-contracts.spec.ts` (1 selected test group) — supports claims only (passed, current; covers no invariant) · claims: Escape closes the dialog and focus returns to its trigger ([GitHub](https://github.com/ApeDevil/v10r/blob/main/tests/browser/frontend-contracts.spec.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/tests/browser/frontend-contracts.spec.ts))

## Proof

- [`/showcases/shell/modals`](/showcases/shell/modals)

## Relationships

**Applies (principles to review the work against)**

- [Design philosophy & three-tier theming](/docs/pattern-library/design-philosophy) — Visual design decisions and new tokens in these records follow its content-first, accessibility-driven principles and the three-tier token layering.

**Assumes (platform conventions in scope)**

- [Component-first UI system](/docs/pattern-library/component-system) — UI records are built from the layered component system (component-first); they assume it rather than build it.

**Built on by**

- [Keyboard shortcuts registry + help modal](/docs/pattern-library/keyboard-shortcuts)


---

_Machine-readable record: `modal-layer-stack` in `pattern-library/registry.json`._
