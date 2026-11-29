---
title: "Modals & layer stack"
description: "Manages a stacked layer of modals and dialogs (quick search, shortcuts help, session expiry) through a shared state module and dialog primitives."
category: "App Shell & Navigation"
---

# Modals & layer stack

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** App Shell & Navigation · **Tier:** light · **Maturity (derived):** implemented (health: 1 unverified-showcase) · **Risk:** low — structural pattern, no external services

Manages a stacked layer of modals and dialogs (quick search, shortcuts help, session expiry) through a shared state module and dialog primitives.

**When to use:** Reach for it when opening a new modal that must coexist with, or stack above, other overlays.

**Capabilities:** modal stack · overlay management

[Explore its composition, dependencies, evidence and adoption plan](/docs/pattern-library/explorer?id=modal-layer-stack)

## Docs

- [docs/blueprint/app-shell/shell-state.md](/docs/blueprint/app-shell/shell-state) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/app-shell/shell-state.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/app-shell/shell-state.md))

## Code

- `src/lib/state/modals.svelte.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/state/modals.svelte.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/state/modals.svelte.ts))
- `src/lib/components/primitives/dialog/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/components/primitives/dialog) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/components/primitives/dialog))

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
