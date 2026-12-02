# Inventory 3 — frontend semantic inventory (Slice 8)

Read-only inventory of `/home/user/v10r` (2026-11-30). Each finding has four parts:
- **Observed:** a fact I verified, with file:line.
- **Inferred:** the risk, as my reading of it.
- **Target:** the proposed end state.
- **Severity:** my guess (H/M/L).

Findings tagged **[Desk]** fall under D-14: record them now and coordinate the fix with the Desk refactor. Do not fix them separately.

## Surface map (observed)

| layer | where | naming in practice |
|---|---|---|
| route / page | `src/routes/[[locale=locale]]/{(public),account,admin,auth}/**/+page.svelte`, plus `src/routes/(dev)` | SvelteKit files |
| route-private UI | 15 `_components/`, 5 `_sections/`, 1 `_state/`, 1 `_data/`, 1 `_policy/` | `_sections/*Section.svelte` (29 files) are showcase page sections. 3 `*Section.svelte` files live in `_components/` instead. 2 route-private components sit loose in a route dir: `admin/feedback/[id]/DevelopmentPanel.svelte`, `(public)/showcases/3d/animated-scene/Scene.svelte` |
| "views" | no formal layer. `*View.svelte`: `ProduceView`, `ComposeView` (showcase `_components`), `ToolTopologyView` (admin), `DockMobileView` (desk) | `View` in `docs/naming.md:273` is the **MCP Apps View** (`ui://` resource), and `view` at `:97` is a `ToolRisk` |
| "panels" | Desk `panels/<type>/*Panel.svelte`; outside Desk: `QuotaPanel`, `PartInfoPanel`, `CustomizerPanel`, `DraftsPanel` (studio), `DevelopmentPanel` (admin) | `panel` is a Desk level in `naming.md:84` (`desk → dock → workspace → panel`) |
| components | `src/lib/components/{primitives,composites,layout,shell}` plus domain dirs `3d, admin, blog, desk, docs, showcases, style, transparency, viz` | barrel `index.ts` excludes `viz/` and `shell/` on purpose (`components/index.ts:5-7`) |
| primitives | `primitives/<kebab>/<Pascal>.svelte` (36 dirs) plus a stray `primitives/ModeChip.svelte` and `primitives/pill-variants.ts` at the root | — |
| state | `src/lib/state/` (24 modules + index), plus 26 `.svelte.ts` modules under `components/**`, plus 2 under routes | see F-6 and F-7 |
| navigation | `src/lib/nav/` (`nav.ts`, `admin.ts`, `preload.ts`, `follow.ts`) composing `#lib/showcases/catalog`, `#lib/studio/catalog.ts`, `#lib/workflows/catalog.ts`, `#lib/docs/sections.ts` | see F-3 |

---

## F-1 — `panel` is used outside the Desk for unrelated concepts
- **Observed:**
  - `docs/naming.md:84` makes `panel` the leaf of `desk → dock → workspace → panel`.
  - Five non-Desk components use the word: `src/lib/components/admin/ai/QuotaPanel.svelte`, `src/lib/components/3d/PartInfoPanel.svelte`, `src/lib/components/3d/customizer/CustomizerPanel.svelte`, `src/routes/[[locale=locale]]/(public)/studio/architecture/_components/DraftsPanel.svelte`, `src/routes/[[locale=locale]]/admin/feedback/[id]/DevelopmentPanel.svelte`.
  - `naming.md:216` also lists `panel mode` as rejected for the chatbot. The chatbot's `open/minimized` is called "the panel's" phase (`naming.md:187,219`).
- **Inferred:** "panel" has at least three meanings: a Desk panel instance, the chatbot dock, and a generic side box. An agent grepping for panels gets the wrong ones. This breaks One Name, One Concept.
- **Target:**
  - Keep `panel` for the Desk.
  - Rename the others by role: `QuotaCard`/`QuotaSummary`, `PartInfoSheet`/`PartDetails`, `CustomizerSidebar`, `ArchitectureDraftList`, `DevelopmentSection`.
  - Add a naming.md row for the generic side box and for the chatbot "panel".
  - **[Desk]** Do the Desk side of the rename with the refactor.
- **Severity:** M

## F-2 — `workspace` names three different things
- **Observed:**
  - `naming.md:84`: a workspace is a level inside the Desk.
  - `src/lib/components/desk/workspace.types.ts:1-4`: a workspace is "named, saveable dock layout configurations", one of up to 9 snapshots.
  - `naming.md:152` calls **Studio** "the top-level workspace for engineering a system".
  - Desk module headers call the whole Desk "the Desk workspace": `provider-preference.state.svelte.ts:2`, `bot-config.state.svelte.ts:2`, `conversation-storage.state.svelte.ts:2`.
- **Inferred:** naming.md places workspace *below* the dock, while the code treats it as a *saved state of* the dock. Prose also uses "workspace" for the Desk and for Studio. The hierarchy in naming.md is not the containment the code implements.
- **Target:**
  - One definition: "workspace = a named, saved dock layout; the Desk shows one at a time".
  - Rewrite naming.md:84 as a containment statement that matches `Workspace.layout: DockLayoutState`.
  - Strike "workspace" from the Studio row (use "surface" or "area").
  - **[Desk]**
- **Severity:** M

## F-3 — One nav registry claims to be the single source, but account and admin sub-sections keep their own lists
- **Observed:**
  - `src/lib/nav/nav.ts:21` "Navigation registry — the single source of truth for sidebar nav". It composes showcases, workflows, studio and docs catalogs, plus `src/lib/nav/admin.ts`.
  - Consumers: `SidebarNav`, `AdminSidebar`, `NavAccordion`, `NavFlyout`, `NavItem`, `CommandPalette`, `Command`, `DropdownMenu` and `server/search/catalog-map.ts:17`. Search derives from it, which is good.
  - Outside the registry, these hand-written `href` arrays exist:
    - `src/routes/[[locale=locale]]/account/+layout.svelte:12-17`: the six account pages, each with label and icon.
    - Admin sub-layout tab lists: `admin/db/+layout.svelte:12-14` (observe/mirror/runs), `admin/access/+layout.svelte`, `admin/mcp/+layout.svelte`, `admin/analytics/+layout.svelte`.
    - `UserMenu.svelte:249` links `/account` directly.
- **Inferred:**
  - The account area is invisible to `catalog-map` search and to the AI's `navigation grounding` (naming.md:183), because it is not in `navItems`.
  - The admin sub-tabs duplicate route knowledge that `admin.ts` partly holds: `/admin/db` is in `admin.ts:36`, and its three tabs live only in the layout.
  - A route added under `/account` has two places to update, and nothing checks either.
- **Target:**
  - Move `accountNavItems` and admin sub-tabs into `src/lib/nav/` (e.g. `account.ts`, `admin.ts` `tabs` on each group). Layouts render from them.
  - Add a gate: every `+page.svelte` route is either in the nav registry or in an explicit "reached from hub" list. This is the rule already stated at `nav.ts:24-27`.
- **Severity:** M

## F-4 — Three `focusedPanelId` authorities in the Desk
- **Observed:**
  - `src/lib/components/desk/dock.state.svelte.ts:353`: getter `focusedPanelId`, derived from `focusedLeafId` (`:58`).
  - `src/lib/components/desk/desk-context.state.svelte.ts:87`: a separate **module-level** `let focusedPanelId = $state(...)`, set at `:120` and `:152`, which drives AI context chips (`:203,212,230`).
  - `src/lib/components/desk/panel-menus.state.svelte.ts:30`: a third local `focusedPanelId` (`:60-61`).
  - `arrange-action-handlers.ts:66` reads `dock.focusedPanelId`.
- **Inferred:** "which panel is focused" is held in three places, with different update paths. The assistant's awareness (desk-context) can disagree with what the dock shows as focused, so context chips go stale. This is a duplicated state authority under one name.
- **Target:** One authority: `dock.focusedPanelId`, derived. desk-context and panel-menus read it, through the dock context or an injected getter, and keep no copy. **[Desk]**
- **Severity:** H (wrong AI context)

## F-5 — Desk layout persisted in three places
- **Observed:**
  - Live layout is in `dock.state.svelte.ts` (`root`, `panels`, `focusedLeafId`).
  - `dock.persistence.ts:18-39` persists it to `localStorage`.
  - `workspace.state.svelte.ts:48-60,70-87` snapshots the dock into the active workspace on switch (`captureLayout`), syncs to the server (`onSync/onCreate/onUpdate`, `:21-25`), and also uses `localStorage` (`workspace.persistence.ts:2,21,30`).
- **Inferred:** the active workspace's stored layout lags the live dock until the next switch or sync. After a reload, the dock's `localStorage` copy and the active workspace's server/localStorage copy can disagree. It is unclear which one wins.
- **Target:** The active workspace *is* the persisted dock layout. Write one layout record per workspace id, and drop the independent dock key. Document the winner rule. **[Desk]**
- **Severity:** M

## F-6 — Sidebar width persisted twice
- **Observed:**
  - `src/lib/state/sidebar.svelte.ts:17,48-72` stores `{expanded, pinned, expandedWidth}` under `localStorage['sidebar-state']`, and initial state reads that.
  - `:141` also writes a cookie `sidebar-width`, which `src/app.html:41-50` reads before hydration.
  - The width formulas are hand-mirrored in `app.html` ("MIRROR of: sidebarIconSize(), itemSize(), railWidth()", `sidebar.svelte.ts:33-41`).
- **Inferred:** two persisted authorities for one value. Pre-hydration CSS uses the cookie, and hydrated state uses `localStorage`. If they diverge (cleared cookie, another tab), you get a width jump on hydration. The mirrored formula is a second copy of logic that has no test.
- **Target:**
  - The cookie is the only width authority (SSR-readable, matches `state.md`'s cookie-based SSR sync). `localStorage` keeps only `expanded/pinned`, or those move to the cookie as well.
  - Add a test that evaluates the `app.html` inline formula against `railWidth()`.
- **Severity:** L

## F-7 — State-file naming and placement follow three conventions
- **Observed:**
  - `docs/codebase-organization.md:153-155`: app-wide `src/lib/state/[concern].svelte.ts`, component-local `[component].state.svelte.ts`.
  - Actual: `.state.svelte.ts` is used for 17 Desk/explorer/spreadsheet/nav-section/cycle/turn-inspector modules.
  - Plain `.svelte.ts` is used for component-local modules: `desk-bus.svelte.ts`, `desk-bot-session.svelte.ts`, `record-session.svelte.ts`, `spreadsheet-session.svelte.ts`, `composition-editor.svelte.ts`, `theme-colors.svelte.ts`, `attribute-editor.svelte.ts`, `signal-reader.svelte.ts`, `surface-session.svelte.ts`.
  - The route uses a `_state/` dir: `studio/architecture/_state/architecture-studio.svelte.ts`.
  - Two files share one name: `src/lib/components/composites/attributes/record-session.svelte.ts` and `src/lib/components/desk/panels/record/record-session.svelte.ts`.
  - Stale cross-references:
    - Desk headers cite "the reason `desk-context.svelte.ts` documents", but the file is `desk-context.state.svelte.ts` (`provider-preference.state.svelte.ts:5`, `bot-config.state.svelte.ts`, `conversation-storage.state.svelte.ts`).
    - `workspace.state.svelte.ts:3` cites `desk-settings.svelte.ts`, but the file is `desk-settings.state.svelte.ts`.
  - `docs/blueprint/state.md:556-575` "File Structure" lists 7 files. `src/lib/state/` has 24 modules, including `consent`, `form-draft`, `layer-stack`, `leave-guard`, `modals`, `search`, `session`, `style`, `visual-viewport`, `document-autosave/drafts/sessions`, `unsaved-work`, `desk-bot-session-registry`, `branch-operation-monitor` and `chat-client`.
- **Inferred:** an agent cannot tell from a filename whether a module is state, which scope it has, or whether it is SSR-safe. The duplicate `record-session` basename and the stale file references defeat grep-based navigation. state.md presents itself as the map and is not.
- **Target:**
  - One rule, gated by a check in `naming.gate.test.ts`: rune modules under `components/**` end `.state.svelte.ts`, or `.session.svelte.ts` if "session" is kept (see F-8).
  - Rename the Desk record session `desk-record-session.state.svelte.ts`.
  - Generate the state.md file list, or replace it with a pointer to `src/lib/state/index.ts`.
  - **[Desk]** for the Desk files.
- **Severity:** M

## F-8 — "session" is overloaded against the canonical `Session`
- **Observed:**
  - `docs/naming.md:23`: `Session` = "a user's authenticated login".
  - Client modules use "session" for editor, conversation or document lifetimes: `state/chatbot-session.svelte.ts`, `components/desk/panels/bot/desk-bot-session.svelte.ts`, `state/desk-bot-session-registry.ts`, `composites/attributes/record-session.svelte.ts`, `desk/panels/record/record-session.svelte.ts`, `desk/panels/spreadsheet/spreadsheet-session.svelte.ts`, `composites/generative-surface/surface-session.svelte.ts`, `state/document-sessions.ts`.
  - `state/session.svelte.ts` is the auth-session expiry monitor.
- **Inferred:** "session" means both auth and "live object that outlives its component". `SessionMonitor` tears down chatbot and desk-bot "sessions" on logout (`desk-bot-session-registry.ts` header), so the two meanings meet in one file.
- **Target:** Add a naming.md row for the second concept, for example **live session** (`*-session.svelte.ts` = a client object that outlives its component) and keep `Session` for auth. Or rename to `*-live.svelte.ts` / `*Controller`. Pick one and gate it.
- **Severity:** M

## F-9 — Three "draft" concepts; one is missing from naming.md
- **Observed:**
  - `naming.md:171` **form draft** (`state/form-draft.ts`, `form-draft.svelte.ts`, `DraftRecoveryNotice`).
  - `naming.md:233` **document drafts** (`state/document-drafts.ts`, the device copy of document autosave).
  - A third concept has no row: **architecture drafts** (`routes/.../studio/architecture/_state/architecture-drafts.ts`, `_components/DraftsPanel.svelte`), which are saved architecture models.
  - `naming.md:167` also uses "draft connection".
- **Inferred:** the first two are distinct and documented. The third is unregistered, and it collides with "panel" too (F-1). Someone could wire architecture drafts into `unsaved work` (`naming.md:225`) or `DraftRecoveryNotice` by name association.
- **Target:** Add a naming.md row: "architecture draft = a locally saved Studio model", or rename to `saved models`. Rename `DraftsPanel` with F-1.
- **Severity:** L

## F-10 — Two form-validation approaches in actions; Superforms+Valibot is documented as the standard
- **Observed:**
  - `docs/blueprint/forms.md:11-30,54`: Superforms + Valibot for CRUD, settings and feedback; Better Auth client for auth.
  - In code: `superValidate` in 22 `.ts` files and `superForm(` in 19 `.svelte` files, all with `valibot`/`valibotClient` adapters. Zod appears only in sample code (`src/lib/showcases/ax/demo.ts`).
  - **29 `+page.server.ts` actions** call `request.formData()` without `superValidate`. They use hand casts (`formData.get('x') as string`) and ad-hoc `fail(400, { message })`. Examples:
    - `admin/content/tags/+page.server.ts:32-40` ("Tag name is required." is a hardcoded English string, not i18n)
    - `admin/users/+page.server.ts:75-83`
    - `admin/notifications/+page.server.ts:87-93`
  - Only 3 of the admin route files use Valibot or Superforms. The rest of `admin/**` is hand-parsed: peers, models, retrieval, jobs, users, cache, name-check, feedback, posts, comments, tags, access, notifications. So are `account/{connections,security}`, `auth/authorize` and about 10 showcase actions.
  - These are also the pages with raw `<select>`, `<input type=date>` and `<input type=radio>` (Inventory 1, classes 4 and 5).
- **Inferred:**
  - Two validation approaches: schema-validated, and imperative casts. They also return two error shapes: `{ form }` versus `{ message }`.
  - The imperative path has no type narrowing (`as string` on `FormDataEntryValue | null`), no field-level errors, and no client validation. User-facing messages are not localized.
  - Some of these are legitimate one-button actions (a single id field), but nothing tells the two cases apart.
- **Target:**
  - Rule: any action that reads more than one field, or a field from user text, goes through `superValidate(request, valibot(schema))`.
  - Single-id command actions use one shared helper (e.g. `readFormId(request, 'userId')` in `#lib/server/http/`) that validates with Valibot and returns a typed `fail`.
  - Add a gate in `api.gate.test.ts` style: `request.formData()` in `+page.server.ts` is allowed only beside that helper.
- **Severity:** M (H for the i18n part if admin is user-facing)

## F-11 — Overlay state: "modals are mutually exclusive" vs a stacking layer model
- **Observed:**
  - `src/lib/state/modals.svelte.ts:1-16`: "Ensures only one modal is open at a time … opening one closes others". It is used in 11 files: shell, session dialogs, two Desk mobile drawers, the root layout, the modals showcase.
  - `src/lib/state/layer-stack.svelte.ts:1-8`: every dismissible layer (drawer, menu, **modal**, flyout) registers in a *stack*, and Escape peels one layer. It is used in 9 files.
- **Inferred:** two authorities over "what overlay is open", with incompatible models (exclusive vs stacked). A modal opened from a drawer either closes the drawer (modals) or stacks on it (layer-stack), depending on which API the caller used.
- **Target:** Make layer-stack the single overlay authority. Reduce modals to a policy on top of it (`exclusive: true` for app-level dialogs), or remove it. Document the result in `state.md` "UI State".
- **Severity:** M

## F-12 — Selection state: one composite, many hand-rolled authorities
- **Observed:**
  - `composites/selection-bar/SelectionBar.svelte` exists, but has no selection store.
  - Selection is hand-rolled in 20 places as `selected* = $state(...)`: e.g. `showcases/ui/tables/_sections/{Specimen,Cartograph}Section.svelte:14,30` and `ui/menus/_sections/SelectionBarSection.svelte:20` (each a `Set`); every viz graph (`DagGraph.svelte:37`, `TreeGraph.svelte:32`, `NetworkGraph.svelte:53`, `SankeyDiagram.svelte:43`); `ViewerDialog.svelte:33`.
  - The Desk explorer holds **two** selections: `explorer.state.svelte.ts:61` `selectedId` (the tree) and `ExplorerPanel.svelte:44` `selectedAsset` (the preview). They are reconciled by hand at `ExplorerPanel.svelte:139,225`.
  - `naming.md:35-36` reserves **selection** for the planner's `select` stage, and `naming.md:224` reserves `active` for "the selected-item word".
- **Inferred:**
  - No reusable multi-select model (toggle, select-all, indeterminate, clear), even though three table showcases and the SelectionBar showcase need exactly that. This is why the documented "checkbox in table rows" exception exists.
  - In the explorer, the tree selection and the previewed asset can disagree.
  - "selection" as a UI concept has no naming row, and its word is taken by the planner.
- **Target:**
  - A `createSelection<T>()` rune helper in `src/lib/state/` (`Set` + `toggle/all/none/indeterminate`) used by table showcases and `SelectionBar`.
  - The explorer preview derives from `selectedId`. **[Desk]**
  - A naming.md row: "UI selection = `selected`; the planner's is `select` stage".
- **Severity:** L–M

## F-13 — Near-duplicate route component `VizDemoCard.svelte`
- **Observed:** `src/routes/[[locale=locale]]/(public)/showcases/mcp/_components/VizDemoCard.svelte` (215 lines) and `.../showcases/viz/_components/VizDemoCard.svelte` (210 lines) differ in only 6 lines once whitespace is stripped. It is the only non-route `.svelte` basename that appears twice. Both hand-roll `role=tab` buttons (Inventory 1, class 4 → `Tabs`).
- **Inferred:** two copies of one concept, which will drift.
- **Target:** One `components/viz/VizDemoCard.svelte` (or `composites/`), built on `Tabs`. Both routes import it.
- **Severity:** L

## F-14 — Non-component logic lives in `components/desk/`; `#lib/desk/` exists beside it
- **Observed:**
  - `src/lib/components/desk/` holds persistence (`dock.persistence.ts`, `workspace.persistence.ts`, `desk-settings.persistence.ts`), operations (`dock.operations.ts`), types (`workspace.types.ts`, `desk-settings.types.ts`), a bus (`desk-bus.svelte.ts`) and action handlers.
  - `src/lib/desk/` separately holds `layout.types.ts`, `panels.ts`, `arrange-actions.ts`, `formula.ts` and `spreadsheet-cells.ts`.
  - `workspace.types.ts:6` imports `DockLayoutState` from `#lib/desk/layout.types.ts`.
- **Inferred:** two homes for Desk model code. Layout types are split from layout operations. This conflicts with "structure expresses architecture".
- **Target:** `#lib/desk/` holds the framework-free model (types, operations, persistence codecs). `components/desk/` holds `.svelte` plus `.state.svelte.ts` only. **[Desk]** This is the refactor's own scope.
- **Severity:** M

## F-15 — `View` conflicts with naming.md
- **Observed:** `naming.md:273` defines `View` as the MCP Apps `ui://` View (`AppView`). `naming.md:97` defines `view` as a `ToolRisk`. Frontend components `ProduceView`, `ComposeView`, `ToolTopologyView` and `DockMobileView` use "View" for "a page body or composition". The `ModelViewer` / `ViewerScene` / `ViewerOverlay` / `ViewerDialog` family uses "viewer".
- **Inferred:** a third meaning of View. It is low risk while the MCP View stays server-side, but `ToolTopologyView` sits in `components/admin/ai/`, next to the MCP and AI vocabulary.
- **Target:** Add a naming.md row stating that `*View.svelte` is a route-level composition, and keep `AppView` for MCP. Or rename the four to `*Workspace` / `*Stage` / `*Body`. Avoid `Workspace` because of F-2.
- **Severity:** L

## F-16 — Semantic hierarchy of page / section / component has no naming row
- **Observed:**
  - `docs/naming.md` has no entry for the frontend layering: route page, page section (`_sections/*Section.svelte`), route-private component (`_components/`), shared composite or primitive.
  - `docs/blueprint/design/components.md` covers primitives, composites and the meta-chrome exception (`:214-216`).
  - Placement is inconsistent: 3 `*Section.svelte` in `_components/`; `DevelopmentPanel.svelte` and `Scene.svelte` loose in route dirs; `primitives/ModeChip.svelte` and `primitives/pill-variants.ts` outside the folder-per-primitive convention (`codebase-organization.md:151`).
- **Inferred:** agents place new UI by imitation, and the examples disagree.
- **Target:** A naming.md row and a `codebase-organization.md` rule: `_sections/` for page sections, `_components/` for route-private parts, nothing loose. A small gate that lists route-dir `.svelte` files that are neither `+*` nor under `_*`. Today there are 2.
- **Severity:** L

---

## Severity summary

| sev | findings |
|---|---|
| H | F-4 (three `focusedPanelId` authorities: AI context can disagree with the UI) [Desk] |
| M | F-1 panel, F-2 workspace, F-3 nav authority gaps, F-5 layout persisted three ways [Desk], F-7 state-file naming and stale refs, F-8 session, F-10 two validation approaches, F-11 modals vs layer-stack, F-14 Desk code split [Desk] |
| L | F-6 sidebar width twice, F-9 architecture drafts, F-12 selection, F-13 VizDemoCard dup, F-15 View, F-16 page/section layering |

Not verified, out of scope for a read-only pass: runtime behavior of F-4, F-5 and F-6. These come from reading the code, not from running the app.
