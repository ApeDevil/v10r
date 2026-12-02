---
title: "Toasts"
description: "Ephemeral, stacking feedback messages (success/error/warning/info) shown in response to user-initiated actions, distinct from the persistent notification…"
category: "App Shell & Navigation"
---

# Toasts

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** App Shell & Navigation · **Tier:** light · **Maturity (derived):** implemented (health: 1 unverified-showcase) · **Risk:** low — structural pattern, no external services

Ephemeral, stacking feedback messages (success/error/warning/info) shown in response to user-initiated actions, distinct from the persistent notification center.

**When to use:** Reach for it when giving immediate feedback for a user action such as a save, delete, or copy, optionally with an undo affordance.

**Capabilities:** toast notifications · stacking feedback

[Explore its composition, dependencies, evidence and adoption plan](/docs/pattern-library/explorer?id=toasts)

## Docs

- [docs/blueprint/app-shell/toast.md](/docs/blueprint/app-shell/toast) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/app-shell/toast.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/app-shell/toast.md))

## Code

- `src/lib/components/composites/toast/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/components/composites/toast) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/components/composites/toast))
- `src/lib/state/toast.svelte.ts` ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/state/toast.svelte.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/state/toast.svelte.ts))

## Proof

- [`/showcases/shell/toasts`](/showcases/shell/toasts)

## Relationships

**Applies (principles to review the work against)**

- [Design philosophy & three-tier theming](/docs/pattern-library/design-philosophy) — Visual design decisions and new tokens in these records follow its content-first, accessibility-driven principles and the three-tier token layering.

**Assumes (platform conventions in scope)**

- [Component-first UI system](/docs/pattern-library/component-system) — UI records are built from the layered component system (component-first); they assume it rather than build it.


---

_Machine-readable record: `toasts` in `pattern-library/registry.json`._
