---
title: "Explorer panel"
description: "One recursive tree over heterogeneous content APIs: adapters normalize every source into an ExplorerNode with a capability set, and the context menu, touch…"
category: "Desk Workspace"
---

# Explorer panel

> Generated from `pattern-library/registry.json` — do not edit by hand; change the registry and run `bun run patterns:build`.

_Index card — the docs below are the canonical explanation; deep-tier pattern pages additionally carry invariants and emulation notes._

**Kind:** pattern — build it in the target project

**Category:** Desk Workspace · **Tier:** light · **Maturity (derived):** demonstrated (health: 1 unverified-showcase) · **Risk:** medium — mutates posts, assets, and files through their APIs

One recursive tree over heterogeneous content APIs: adapters normalize every source into an ExplorerNode with a capability set, and the context menu, touch kebab, drag-and-drop, and inline rename/delete are all driven by capabilities — not per-type branching.

**When to use:** Use when a file-browser UI must merge several backends (posts, assets, files) and every row action should be declaratively controlled per item type.

**Capabilities:** unified file tree · capability-driven menus · adapter normalization

[Explore its composition, dependencies, evidence and adoption plan](/ontology/desk-explorer)

**Needs:** conditional relational-db (when layouts follow a signed-in user across devices; in one browser local storage holds them; via desk-workspace)

## Avoid when

- One backend with one item type: a plain list or tree needs no adapters or capability sets

## Alternatives

- **One page or tab per content type** — prefer when people never look across types

## Docs

- `docs/blueprint/desk/README.md` — § Explorer Panel — ExplorerNode, adapters, capability-driven menu ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/desk/README.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/desk/README.md))

## Code

- `src/lib/components/desk/panels/explorer/` ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/components/desk/panels/explorer) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/components/desk/panels/explorer))
- `src/lib/components/desk/panels/explorer/node.ts` — ExplorerNode + NodeCapability — the unifying interface ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/desk/panels/explorer/node.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/desk/panels/explorer/node.ts))
- `src/lib/components/desk/panels/explorer/context-menu-items.ts` — Capability-driven menu builder shared by right-click menu and touch kebab ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/desk/panels/explorer/context-menu-items.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/desk/panels/explorer/context-menu-items.ts))
- `src/lib/components/desk/panels/explorer/explorer-intents.ts` — Pending moves and pins, confirmed or rejected one by one ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/desk/panels/explorer/explorer-intents.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/desk/panels/explorer/explorer-intents.ts))

## Evidence

_What each check covers and its current result (generated ledger; proven = every declared invariant is verified by applicable, current evidence; not mathematical proof and not a claim of universal correctness)._

- unit-test `src/lib/components/desk/panels/explorer/explorer-actions.test.ts` — supports claims only (passed, current; covers no invariant) · claims: Moves and pins show at once and roll back exactly; a refused rename or delete keeps the server's message on screen; a source that fails to load keeps the current tree and says so. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/desk/panels/explorer/explorer-actions.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/desk/panels/explorer/explorer-actions.test.ts))
- unit-test `src/lib/components/desk/panels/explorer/explorer-intents.test.ts` — supports claims only (passed, current; covers no invariant) · claims: Pending changes are applied over the confirmed tree and settled one by one. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/desk/panels/explorer/explorer-intents.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/desk/panels/explorer/explorer-intents.test.ts))
- unit-test `src/lib/components/desk/panels/explorer/context-menu-items.test.ts` — supports claims only (passed, current; covers no invariant) · claims: The context menu is built from the node's capabilities. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/desk/panels/explorer/context-menu-items.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/desk/panels/explorer/context-menu-items.test.ts))

## Proof

- [`/showcases/desk`](/showcases/desk)

## Relationships

**Builds on (must be available; the target’s own equivalent satisfies it)**

- [Desk workspace](/docs/pattern-library/desk-workspace) — The explorer is a panel of the workspace.

**Applies (principles to review the work against)**

- [Design philosophy & three-tier theming](/docs/pattern-library/design-philosophy) — Visual design decisions and new tokens in these records follow its content-first, accessibility-driven principles and the three-tier token layering.

**Assumes (platform conventions in scope)**

- [Component-first UI system](/docs/pattern-library/component-system) — UI records are built from the layered component system (component-first); they assume it rather than build it.


---

_Machine-readable record: `desk-explorer` in `pattern-library/registry.json`._
