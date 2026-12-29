# Desk workspace

> Generated from `pattern-library/registry.json` by `scripts/agent-skills/build.ts` — do not edit; change the registry and run `bun run skills:build`.

**Kind:** pattern — build it in the target project

**Category:** Desk Workspace · **Tier:** deep · **Maturity (derived):** demonstrated (health: 1 stale · 3 unverified-showcase) · 0/6 invariants verified, 5 partial · **Risk:** medium — persists workspace layout locally and via the file registry; browser storage outlives a session, so its keys must carry the user

A full-page multi-panel workspace on a binary split-tree dock: resizable panes, drag-and-drop tabs, a panel-type registry, typed cross-panel pub/sub (DeskBus), one persisted desktop tree with total focus derivation, and a mobile chrome that is a projection over the same state — never a second layout.

**When to use:** Use for IDE-like authoring surfaces where several content types (editor, explorer, spreadsheet, AI bot) must coexist, communicate, and stay AI-drivable — and where the same workspace must work on phones without forking its state model.

**Capabilities:** dock layout panels · workspace persistence · panel focus model · cross-panel pub/sub · mobile workspace projection · panel registry

[Explore its composition, dependencies, evidence and adoption plan](https://www.v10r.dev/ontology/desk-workspace)

**Needs:** conditional relational-db (when layouts follow a signed-in user across devices; in one browser local storage holds them)

## Avoid when

- One content type in one view — a page with one panel needs no split tree, panel registry or DeskBus
- Panels that never talk to each other or to an AI — DeskBus and the desk effect contract pay off only when panels coordinate
- A phone layout that must differ structurally — mobile here is a projection that may focus, open or close panels, never split or resize

## Alternatives

- **A single page with layout primitives (Stack, Cluster, a fixed split)** — prefer when the content types and their arrangement are fixed and users never rearrange, split or tab them
- **An embedded DockLayout inside a Card with mobileChrome="bar"** — prefer when the workspace is one section of a page rather than the whole viewport

## Docs

- `docs/blueprint/desk/README.md` — The hub: focus architecture, desk effect contract, mobile chrome, Explorer, DeskBus channels ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/desk/README.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/desk/README.md))
- `docs/blueprint/desk/spreadsheet.md` — How a new file-backed panel type joins the workspace ([GitHub](https://github.com/ApeDevil/v10r/blob/main/docs/blueprint/desk/spreadsheet.md) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/docs/blueprint/desk/spreadsheet.md))

## Code

- `src/lib/components/desk/` — The whole composite: DockLayout, leaves, tab bars, mobile chrome, state modules ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/components/desk) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/components/desk))
- `src/lib/components/desk/dock.state.svelte.ts` — Split-tree state: total focus derivation (focusedLeafId → first non-empty leaf fallback), focusSeq counter ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/desk/dock.state.svelte.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/desk/dock.state.svelte.ts))
- `src/lib/components/desk/dock.operations.ts` — Pure tree math (split/remove/move) — kept side-effect-free and unit-tested as such ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/desk/dock.operations.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/desk/dock.operations.ts))
- `src/lib/components/desk/panel-actions.ts` — focusPanel() — the single focus writer every activation path goes through (tabs, drawer rows, AI effects, deep links) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/desk/panel-actions.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/desk/panel-actions.ts))
- `src/lib/components/desk/desk-bus.svelte.ts` — Typed pub/sub channels between panels (context-scoped factory, not module state) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/desk/desk-bus.svelte.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/desk/desk-bus.svelte.ts))
- `src/lib/server/desk/` — File registry domain module + DockLayoutState valibot schemas ([GitHub](https://github.com/ApeDevil/v10r/tree/main/src/lib/server/desk) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/tree/main/src/lib/server/desk))
- `src/lib/components/desk/compose-menus.ts` — The one composer of panel menus ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/desk/compose-menus.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/desk/compose-menus.ts))

## Evidence

_What each check covers and its current result (generated ledger)._

- unit-test `src/lib/components/desk/dock.state.svelte.test.ts` (3 selected test groups) — partially verifies (passed, current) · covers one-focused-panel (partly) · claims: createDockState derives a single focusedLeafId/focusedPanelId: first non-empty leaf by default, a restored persisted leaf, a fallback when the stored leaf leaves the tree, and null only when no panel is open. addPanel and ensurePanelType move focus to the inserted or existing panel; focusPanel activates and focuses idempotently and reports presence; openOrCycle cycles instances and creates one when absent. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/desk/dock.state.svelte.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/desk/dock.state.svelte.test.ts))
- unit-test `src/lib/components/desk/dock.state.svelte.test.ts` (1 selected test group) — partially verifies (passed, current) · covers effect-leaves-visible (partly) · claims: focusSeq increments on every setFocusedLeaf call, repeats included. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/desk/dock.state.svelte.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/desk/dock.state.svelte.test.ts))
- unit-test `src/lib/components/desk/dock.state.svelte.test.ts` (15 selected test groups) — supports claims only (passed, current; covers no invariant) · claims: The dock operations find, replace, split, add and remove tabs in the binary split tree, promote a sibling on removal, compute depth and drop zones (20% edges), and cycle panels of a type. The dock reducer activates, closes, moves (center = tab, edge = split, MAX_DEPTH falls back to tab), reorders and drags panels; the unsaved-close guard holds unsaved panels behind one confirm per batch; onPanelClosed fires on every close path; duplicatePanel mints a twin naming the same file. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/desk/dock.state.svelte.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/desk/dock.state.svelte.test.ts))
- unit-test `src/lib/server/desk/schemas.parity.test.ts` — partially verifies (passed, current) · covers schema-field-parity (partly) · claims: CreateWorkspaceSchema keeps every top-level key of a Required<DockLayoutState> literal, SyncWorkspaceSchema preserves focusedLeafId, and focusedLeafId stays optional. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/server/desk/schemas.parity.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/server/desk/schemas.parity.test.ts))
- unit-test `src/lib/components/desk/compose-menus.test.ts` (1 selected test group) — partially verifies (passed, current) · covers same-menu-array (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/desk/compose-menus.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/desk/compose-menus.test.ts))
- browser-test `tests/browser/desk-menu-parity.spec.ts` (1 selected test group) — stale · covers same-menu-array (partly) ([GitHub](https://github.com/ApeDevil/v10r/blob/main/tests/browser/desk-menu-parity.spec.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/tests/browser/desk-menu-parity.spec.ts))
- browser-test `tests/browser/ui-showcases.spec.ts` (1 selected test group) — supports claims only (passed, current; covers no invariant) · claims: Tabs and activity bar work outside the desk; the layout survives a reload. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/tests/browser/ui-showcases.spec.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/tests/browser/ui-showcases.spec.ts))
- unit-test `src/lib/components/desk/dock.state.svelte.test.ts` (1 selected test group) — supports claims only (passed, current; covers no invariant) · claims: A drop on a panel's own edge changes nothing; opening an open panel focuses it and keeps its unsaved mark; splits stop at the depth cap; unsaved work survives a move and is dropped by the confirmed close. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/desk/dock.state.svelte.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/desk/dock.state.svelte.test.ts))
- unit-test `src/lib/components/desk/persistence.test.ts` — supports claims only (passed, current; covers no invariant) · claims: Unparseable, outdated or structurally invalid layouts load as null, tabs of unknown panels are pruned, and a workspace the dock cannot render is left out, from storage and from the server. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/desk/persistence.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/desk/persistence.test.ts))
- unit-test `src/lib/components/desk/panel-menus.state.svelte.test.ts` — partially verifies (passed, current) · covers no-module-state (partly) · claims: Two panel-menu registries on one page do not see each other's menus. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/desk/panel-menus.state.svelte.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/desk/panel-menus.state.svelte.test.ts))
- unit-test `src/lib/components/desk/dock-mobile.state.svelte.test.ts` (1 selected test group) — partially verifies (passed, current) · covers no-module-state (partly) · claims: Two docks do not share an open mobile surface. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/desk/dock-mobile.state.svelte.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/desk/dock-mobile.state.svelte.test.ts))
- unit-test `src/lib/components/desk/dispatch-desk-effect.test.ts` (1 selected test group) — partially verifies (passed, current) · covers effect-leaves-visible (partly) · claims: An open effect on a real dock leaves the file's panel focused, once, also when it was closed before the effect arrived. ([GitHub](https://github.com/ApeDevil/v10r/blob/main/src/lib/components/desk/dispatch-desk-effect.test.ts) · [GitLab](https://gitlab.com/ApeDevil/v10r/-/blob/main/src/lib/components/desk/dispatch-desk-effect.test.ts))

## Proof

- [`/showcases/desk`](https://www.v10r.dev/showcases/desk)
- [`/showcases/ui/dock`](https://www.v10r.dev/showcases/ui/dock) — The same DockLayout in a Card, with mobileChrome="bar"
- [`/showcases/ui/splits/reorderable`](https://www.v10r.dev/showcases/ui/splits/reorderable)
- [`/showcases/ui/splits/resizable`](https://www.v10r.dev/showcases/ui/splits/resizable)

## Invariants

- `desktop-tree-persisted` [not verified] The persisted DockLayoutState is always the desktop tree; mobile is a projection over it — mobile paths may focus, open, or close panels, never split or resize.
- `one-focused-panel` [partially verified] Exactly one focused panel per dock instance on every surface. Menus, AI page context, and the mobile visible panel all derive from it; every activation path writes through focusPanel().
- `schema-field-parity` [partially verified] Every DockLayoutState field must exist in DockLayoutStateSchema in the same commit — valibot strips unknown keys silently, so a missed field diverges the DB lane without an error.
- `no-module-state` [partially verified] No module-level $state for per-dock-instance concerns (panel menus, mobile surfaces) — context-scope them so two dock instances on one page cannot cross-talk. Singleton-ness follows the resource: per-tab resources like the visual viewport may be module singletons.
- `same-menu-array` [partially verified] The desktop panel kebab and the mobile commands sheet offer the same panel actions, composed once by composePanelMenus(). The one exception is the dock-level View menu: the sheet leaves it out, because on a phone the panels drawer opens panels and preferences and nothing splits.
- `effect-leaves-visible` [partially verified] A desk effect that surfaces a panel leaves it visible without further interaction — overlay auto-close (focusSeq) is part of the effect, not a courtesy.

## Emulation notes

- Build the tree math as pure functions over a plain node type first (dock.operations.ts) and test it in isolation; wire reactivity in a separate .svelte.ts state class.
- Vitest's node environment compiles Svelte in SERVER mode: factory-scoped $derived evaluates once and freezes. Any derived state you want to unit-test must be a plain function reading $state sources.
- Make focus total, not optional: the stored focusedLeafId if it still resolves, else the first non-empty leaf. Consumers never handle a 'nothing focused' state while panels exist.
- Bump a monotonic focusSeq on every focus write, repeats included — overlays close by watching it, which makes 'AI focused the already-visible panel' still dismiss the drawer.
- Keep closed panels in the panels registry (only the tree entry is removed) — that is what makes close-undo a cheap re-attach instead of a state reconstruction.
- Keep a panel's content outside the panel component: moving a tab mounts it again. The workspace renders in the browser only.

## Relationships

**References (context only, never a step)**

- [Portable workspace](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/portable-workspace.md) — Documents that stay in a folder of the person: this Desk's Local mode.
- [Adaptive feature supply](adaptive-feature-supply.md) — How panel and tool code can arrive on first use, and the measurement that keeps this Desk loading it with the page.

**Applies (principles to review the work against)**

- [Design philosophy & three-tier theming](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/design-philosophy.md) — Visual design decisions and new tokens in these records follow its content-first, accessibility-driven principles and the three-tier token layering.

**Assumes (platform conventions in scope)**

- [Multi-client core](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/multi-client-core.md) — Server-side records put their logic in a framework-free domain module behind thin adapters (UI, AI tools, REST, jobs).
- [Component-first UI system](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/component-system.md) — UI records are built from the layered component system (component-first).

**Built on by**

- [Spreadsheet panel](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/desk-spreadsheet-panel.md)
- [Desk mobile chrome](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/desk-mobile-chrome.md)
- [Composed panel menus](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/desk-panel-menus.md)
- [AI desk effects](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/desk-ai-effects.md)
- [Explorer panel](https://github.com/ApeDevil/v10r/blob/main/docs/pattern-library/desk-explorer.md)

**Referenced by**

- [Adaptive feature supply](adaptive-feature-supply.md)


---

_Machine-readable record: `desk-workspace` in `pattern-library/registry.json`._
