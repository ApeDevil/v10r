---
title: "Idle and speculative work"
description: "Useful non-critical preparation performed after the page is interactive: preloading probable code, hydrating embeds on intersection, and the PWA's idle update…"
category: "Interaction Velocity"
---

# Idle and speculative work

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** Interaction Velocity · **Tier:** light · **Maturity (derived):** implemented · **Risk:** low — never on a correctness path

Useful non-critical preparation performed after the page is interactive: preloading probable code, hydrating embeds on intersection, and the PWA's idle update toast, which never calls skipWaiting on its own.

**When to use:** Use to spend the idle time between the critical render and the next interaction — warming caches, loading probable feature code, preparing indexes.

**Capabilities:** idle work · speculative preparation · lazy hydration

[Explore its composition, dependencies, evidence and adoption plan](/ontology/idle-work)

## Avoid when

- The page is wrong or incomplete until the work has run: idle time may never come

## Alternatives

- **Load on the first intent (hover, focus, open)** — prefer when use is uncertain and a short wait on first use is acceptable

## Docs

- [docs/blueprint/velocity/interaction.md#idle-and-speculative-work](/docs/blueprint/velocity/interaction) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/velocity/interaction.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/velocity/interaction.md))

## Code

- `src/lib/nav/preload.ts` — preloadOnIdle, with the Safari timeout fallback ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/nav/preload.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/nav/preload.ts))
- `src/lib/actions/hydrate-embeds.ts` — Hydrates on intersection rather than on load ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/actions/hydrate-embeds.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/actions/hydrate-embeds.ts))
- `src/lib/components/shell/AppShell.svelte` — Warms the command palette with requestIdleCallback and a timer fallback ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/shell/AppShell.svelte) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/shell/AppShell.svelte))

## Relationships

**References (context only, never a step)**

- [Intent-based preloading](/docs/pattern-library/intent-preloading) — Both prepare probable next work: idle work after interactivity, intent preloading on intent signals; neither needs the other.

**Applies (principles to review the work against)**

- [Design philosophy & three-tier theming](/docs/pattern-library/design-philosophy) — Visual design decisions and new tokens in these records follow its content-first, accessibility-driven principles and the three-tier token layering.

**Assumes (platform conventions in scope)**

- [Component-first UI system](/docs/pattern-library/component-system) — UI records are built from the layered component system (component-first); they assume it rather than build it.

**Referenced by**

- [Intent-Driven Execution](/docs/pattern-library/intent-driven-execution)


---

_Machine-readable record: `idle-work` in `pattern-library/registry.json`._
