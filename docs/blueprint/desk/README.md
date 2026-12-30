# Desk Workspace

The desk (`/showcases/desk`) is a full-page immersive workspace built on DockLayout — a binary split tree with resizable panes, drag-and-drop tabs, and a panel registry. Content types register as panel types; the desk orchestrates them.

## Topics

| File | Main Topics |
|------|-------------|
| **[spreadsheet.md](./spreadsheet.md)** | Spreadsheet as file type, `desk.file` registry table, REST API (`/api/desk/files`), Explorer integration, auto-save, dual-mode panel |
| **[portable-workspace.md](./portable-workspace.md)** | Reusing Local mode elsewhere: what to take, what to tell people, limits, recovery, what was proven on which device |

## Visitors: the guest Desk

A signed-out visitor is not sent to sign-in. The layout load returns `deskGuest: true` without touching the database, and the page loads `GuestDesk` (`#lib/components/desk/guest/`) on demand: the same DockLayout with three browser-only panels (notes, budget sheet, a sample assistant conversation), three workflow layouts, an Add panel menu and Reset demo. Everything it keeps sits under the `desk-guest` localStorage keys; it calls no `/api/desk` endpoint. The assistants answer only signed-in readers, so the guest assistant panel links to sign-in with `returnTo` set to the Desk with the bot open. Signed-in readers get the full Desk unchanged. Checked by `tests/browser/desk-guest.spec.ts`.

## Local: a folder on this device

"This device" in the bar above the Desk opens `LocalDesk` (the route's `_local/`), with or without an account. Projects, documents and recovery live in a folder the person chooses, through the [workspace contracts](../../../src/lib/workspace/README.md). Why it is built apart from the account's Desk: every one of that Desk's lanes (API, drafts, context, layouts) leaves the device or keeps a copy in the browser.

- `LocalWorkspaceSession` (`#lib/components/desk/local/`) holds the connection, the project and the open documents. It outlives the page and an account change, so unsaved text survives both; while there is any, it holds `beforeunload`.
- **The start page** has two ways to the first word: a workspace in a folder, or a try in the tab. A remembered folder is one click away and opens with the project and documents that were open (`last-opened.ts`, kept in the folder, not in the browser).
- **Saved** means the storage confirmed the write. Saves follow 2 s after the last keystroke and at the latest after 10 s; those close together share one earlier version.
- **Changes from elsewhere** are looked for when the window gets the focus and on Refresh. A document without unsaved text shows the new content and says so; one with unsaved text shows both side by side, with "Keep both" as a third way.
- **Nothing is lost by a click.** Deleting offers Undo and fills "Recently deleted", every document has "Earlier versions", and restoring one keeps the text it replaces.
- **Files come in** through "Import files" or by dropping files and whole folders anywhere on the Desk. One line says what stayed out, with the reasons behind "Details". Files that another program put into the folder are offered with "Add all". Word and Excel files become documents of the Desk; the files themselves stay as they are.
- **A new project can start from an example** (a trip, a budget, a novel), three real projects per language that a person changes or deletes like their own.
- **Pictures belong to a project** like documents: they are shown, renamed, moved, deleted and backed up. One dropped on or pasted into a Markdown text comes to lie beside it, and the text shows it.
- **Moving or renaming** a document that others link to asks whether to correct those links.
- **Sheets, CSV and records** open in the grid and the record form, and as text where those would lose something. A sheet file holds several sheets, number formats and a chart that follows its cells: [file formats](../../../src/lib/components/desk/local/file-formats.md).
- **Nothing private is remembered.** `privatePanelTypes` keeps document panels out of the stored layout, `suspendTelemetry()` stops all telemetry while Local is open, and no Local panel offers context to the assistant. The browser keeps the mode, the arrangement and, if asked, a reference to the folder and the application files for offline use; `/privacy` names them.
- **Editing.** `TextSource` edits every document as text and keeps line ends and a byte order mark as the file had them (`typed-text.ts`). `WrittenText` adds find and replace and a word count, for Markdown also the outline and the tools that set marks (`markdown-tools.ts`); each writes as if typed, so the browser's undo takes it back. Markdown opens in `MarkdownEditor`, which loads a preview when it is asked for. A checkbox in the preview changes its mark in the text.
- **Copies for other programs** are downloads from the File menu: a sheet or table as `.xlsx`, a Markdown text as one web page with its pictures inside, or as a PDF through the browser's print window (`page-copy.ts`).
- **"Beta"** in the bar says what the Desk promises: files that stay readable without us, and no replacement for a backup. "Tell us" opens `/feedback` in a new tab with nothing filled in.
- **A preview asks no server for anything.** A file may come from anybody, so `renderDocument` (`#lib/utils/markdown.ts`) draws only pictures of the project, shows any other as its description, and drops every other embed. A relative link opens that document of the project; one that leads nowhere in it is only text, because the site's router would otherwise request its address. Links to other sites wait for a click. The preview passes `narrate={false}`, so no text in a file can start Read aloud. A text that cannot be drawn leaves a notice in place of the preview; one written to slow the Markdown parser down can still hold up the tab, which is why the preview never opens by itself.
- **Where the browser has no folder access** the same view works on a workspace in the tab's memory, says so all the time, and never says "saved". Backup files are offered in both.
- **One Workspace menu** in the Desk holds what concerns the folder: backups, another folder, remembering it, offline use, disconnecting. "Workspaces and storage" in the bar above opens [the controls](../../../src/lib/workspace/README.md#what-a-person-can-see-and-change).
- **Without a connection** it keeps working in an open tab, and it opens again where the person chose "Make available offline": [the offline Desk](../../../src/lib/pwa/offline-desk.md).
- Links with `?open`, `?panel` or `?post` mean the account's Desk and open that one.

- **Every field that takes a person's words has `autocomplete="off"`.** Chrome otherwise writes its text into the profile for "Restore pages".

Checked by `tests/browser/desk-local.spec.ts`, `desk-local-fixes.spec.ts`, `desk-local-tables.spec.ts`, `desk-local-pictures.spec.ts`, `desk-local-beta.spec.ts`, `desk-offline.spec.ts`, `desk-privacy.spec.ts` and `workspace-controls.spec.ts`, and [once from end to end in real windows](../../../scripts/workspace/scenario/README.md).

## Desk Infrastructure

The origin design for the shared infrastructure (DockLayout, panel registry, activity bar, layout presets) lives in [blog.md](../blog.md) under "Editor: Desk Integration" — the desk was built alongside the blog as the first content type. That section is a design record; the current authoritative structure is this file. Key concepts:

- **DockLayout** — binary split tree, resizable, persistent, drag-and-drop tabs
- **Panel registry** — `#lib/desk/panels.ts` declares the panel types; the page's `panelContent` snippet renders each

Every panel's code except the record panel's arrives with the page. A measured alternative, code supplied on first opening, is in [Adaptive Feature Supply](../architecture/adaptive-feature-supply.md); the measurement did not support it for this Desk.

### Focus Architecture

Exactly one focused panel per dock instance, on every surface. Menus, Velo's page context, and the mobile visible panel all derive from it — none of them holds its own copy.

- **Total derivation** (`dock.state.svelte.ts`): the stored `focusedLeafId` resolves to a leaf if it still exists and holds tabs; otherwise focus falls back to the first non-empty leaf. `focusedPanelId` is always the focused leaf's `activeTab`. There is no "nothing focused" state while any panel is open.
- **Single writer**: all activation paths go through `focusPanel(dock, panelId)` (`panel-actions.ts`) — tab clicks, mobile tab strip, drawer rows, AI effects, `?open=`/`?panel=` deep links. It activates the tab *and* focuses the leaf, idempotently.
- **`focusSeq`** — a monotonic counter bumped on every `setFocusedLeaf` call, repeats included. Overlays (panels drawer, commands sheet) auto-close by watching it, so "AI focused the already-visible panel" still dismisses the drawer.
- **Persistence**: `focusedLeafId` is an optional field of `DockLayoutState`, saved to localStorage and the workspace DB lane. **Invariant: every `DockLayoutState` field must exist in `DockLayoutStateSchema` (`#lib/server/desk/schemas.ts`) in the same commit** — valibot strips unknown keys silently, and `schemas.parity.test.ts` gates this.
- **Page exit**: browser writes wait 300 ms; `pagehide` delivers a waiting one at once, so the last arrangement survives (`deferred-write.ts`). It leaves a key alone that Reset or a sign-out cleared meanwhile. A signed-in workspace is sent only when the server lacks its layout.
- **Registries are followers**: the panel-menus registry (`panel-menus.state.svelte.ts`, context-scoped per DockLayout — never module-level) and Velo's desk context both receive focus via follower effects in `DockLayout`; panels register under their **instance id** (`panelId` prop), not their type.

### Desk Effect Contract

AI-driven effects (`dispatch-desk-effect.ts`) receive an `EffectActions` facade (`focusPanel`, `addPanel`, `updatePanel`, `publish`, `findFilePanel`) and return `boolean` — applied or failed. Failures are surfaced in the I/O Log, never swallowed. A desk effect that surfaces a panel leaves it visible without further interaction: `desk:open_panel` focuses the OPEN instance showing the file (found through `file-panel.ts` — `filePanelId` / `fileIdOfPanel` / `findFilePanel`, the one reader of the `<type>-<fileId>[-<suffix>]` id shape the Explorer mints) or adds one, and overlay auto-close (via `focusSeq`) is part of the effect.

A desk effect is a *consequence* of a server tool: the server decides it, nothing is reported back. When the assistant has to **ask** the workspace for something and learn whether it happened — open a file in a panel, bring a panel forward, close one — that is a **client action** (`arrange-action-handlers.ts` over `#lib/desk/arrange-actions.ts`), which reads the dock back and answers `completed` only for a state it observed. Contract and boundaries: [../ai/agent-actions.md](../ai/agent-actions.md).

A published `ai:refresh_file` is a request, not a result. The panel showing the file reloads and answers `ai:file_refreshed { fileId, version, ok }` (the spreadsheet after `autosave.refresh()`, the markdown viewer after its load); the bot's session waits for that answer and writes what the panel now shows to the I/O Log — or that no panel answered.

### Desk Bot session

The bot panel (`panels/bot/ChatPanel.svelte`) is the view over a `DeskBotSession` (`panels/bot/desk-bot-session.svelte.ts`, registered in `#lib/state/desk-bot-session-registry.ts`) keyed by user, workspace and panel — the same outlive-the-panel pattern as the spreadsheet session, so a layout move loses neither the live stream nor the record of which tool effects were already dispatched. Approval is a **proposal run** on the session (`approving` → the server's status, `unknown` until `GET /api/ai/proposals/[id]` settles a lost response); the server's execution receipt message joins the thread, and no model turn follows an approval. `AppShell` tears every session down when the account leaves or changes.

### Markdown viewer

`panels/markdown/MarkdownPanel.svelte` is the read-only panel for a desk markdown file: it loads `GET /api/desk/files/[id]` (which answers `{ file, markdown: { content, version } }` for a markdown file), renders with `renderMarkdown`, registers the document as AI context, reloads on `ai:refresh_file` and answers `ai:file_refreshed`. The Explorer opens a desk file in the panel for its TYPE (`openFilePanel`) — before this panel existed every desk file opened as a spreadsheet and a bot-created document had nowhere to be seen. Editing desk markdown stays the bot's job (approved proposals); an editor here is a separate, later decision.

`panels/record/RecordPanel.svelte` is the panel for a record file — a self-describing record whose attributes the user defines (the [Dynamic Attributes](../dynamic-attributes/pattern.md) pattern). It is an adapter: the editor, its operations and its save queue are generic (`#lib/components/composites/attributes/`, `#lib/dynamic-attributes/`); the panel adds the panel-id → file-id mapping, the Record menu, AI context (a `label: value` text projection, read-only for the bot), the bus refresh, and flushing on leave. Records persist in `desk.record` (`document` JSONB + `version`), parsed by the codec before any lock; a stale save is `409`, an invalid one `422 invalid_record`.

### Mobile Chrome

The persisted `DockLayoutState` is always the desktop tree; mobile is a projection over it — mobile paths only ever `focusPanel` / `ensurePanelType` / `closePanel`, never split or resize. `DockLayout`'s `mobileChrome` prop selects the renderer:

| `mobileChrome` | Renders | Used by |
|----------------|---------|---------|
| `'floating'` (default) | Tab strip + controls pill + drawers | `/showcases/desk` |
| `'bar'` | Legacy bottom type-switcher bar | Workbench showcase (dock inside a Card) |

Floating chrome is **viewport chrome**: the controls pill (like the shell FAB and the drawers) is `position: fixed`, so every occupant of the `--fab-*` slot ladder measures from the same origin and stays aligned regardless of mobile browser-chrome state. `'bar'` is the contained variant for docks embedded in a page. One control per surface:

| Control | Component | Surface |
|---------|-----------|---------|
| Open-panel tab strip (top, 44px, scrollable) | `DockMobileTabs` | tap → `focusPanel` |
| Commands region of the pill (`⋮`) | `DockMobileControls` | bottom sheet with the focused panel's composed menus (`DockMobileCommandsDrawer`) |
| Panels region of the pill (icon + count) | `DockMobileControls` | left drawer, `min(85vw, 320px)`: panel types + open instances, then workspaces (switch, create) — the mobile projection of the desktop activity bar (`DockMobilePanelsDrawer`) |
| App menu | shell `SidebarFab` | untouched — the pill sits left of it via the `--fab-*` slot tokens in `app.css` |

Desktop kebab, mobile commands sheet and the keyboard matcher (`DeskShortcuts`) consume the same `composePanelMenus()` array (registered menus → dock-supplied Panel floor menu → View menu, separators normalised once there) — a difference between the three is a bug. View's toggle rows are derived from the activity-bar items that declare a `shortcut` (`DESK_ACTIVITY_BAR_ITEMS` in `#lib/desk/panels.ts`; the bar's tooltip prints the same chord), so a toggle chord has one declaration. The matcher has no "not while editing" guard: the editor's text is a textarea and that is where Ctrl+S, Ctrl+, and Ctrl+Shift+X matter — every desk chord is a modifier chord and the array is composed per focused panel, so a plain key can never be taken from a field; the constraint this leaves is never to declare a chord the browser owns in a text field. The tab's right-click menu is leaf-scoped (Close Others / Close All) and prints the shared chords it mirrors (`CLOSE_PANEL_SHORTCUT`, `PREFERENCES_SHORTCUT`); its Split and View's Split both mint through `duplicatePanel()`, which keeps a file panel's file. Every command door — kebab, sheet, chord, palette, context menus, the activity bar and its drawer — records `command_invoked` (`trackCommand`), which lands in the authenticated analytics lane and is read on `/admin/analytics/human`. The floor menu is the panel's own home: switch instance, `Close Panel` (Ctrl+W), `About <panel>`; the host lends only the About dialog, whose shortcut table is derived from the same array (`shortcutTableMarkdown`) — `#lib/desk/help.ts` holds prose only. The View menu is dock-level and desktop-only: the mobile sheet and, below the breakpoint, the keyboard matcher pass `viewMenu: null`, because the panels drawer already projects every View command on touch (show-or-open per type, Preferences) and the structural toggle/split verbs must never reach a touch surface — not from a hardware keyboard either. Desk Preferences hides its activity-bar row on that projection for the same reason. Every close route on both projections asks the dock's unsaved-close guard first (`dock.requestClose` / `requestClosePanels`, one confirm per batch); `closePanel` is the raw operation. While the desk is mounted its chords are also listed, display-only, under "Desk" in the shell's `shift+/` dialog. The pill hides while the soft keyboard is open (`data-keyboard='open'` on `<html>`, published by `#lib/state/visual-viewport.svelte.ts`).

### Cross-Panel Communication (DeskBus)

Typed pub/sub for panels to communicate without direct coupling. Factory + Svelte context pattern in `#lib/components/desk/desk-bus.svelte.ts`.

Current channels:

| Channel | Payload | Publisher |
|---------|---------|-----------|
| `editor:content` | `{ content, type, metadata }` | Editor (debounced on change) |
| `editor:document` | `{ documentId, type } \| null` | Editor (on document switch) |
| `files:insert-image` | `{ assetId, fileName, altText, downloadUrl, _nonce }` | Explorer (image insert into editor) |
| `ai:refresh_file`, `ai:file_refreshed`, `ai:refresh_explorer` | AI-driven desk actions | Desk effects dispatched from AI tool receipts (refresh a file panel / the explorer) |

### Explorer Panel

The Explorer (`ExplorerPanel.svelte`) is the unified file browser for all desk content types. Tree structure:

```
blog/                    # Blog posts (draft/published/archived)
assets/
  images/                # Uploaded images (R2-backed)
data/                    # Desk folders + spreadsheet, markdown and record files
  [user folders]/        # Nested desk.folder hierarchy
```

The Explorer fetches from six sources in parallel: `/api/blog/posts`, `/api/blog/post-folders`, `/api/blog/assets`, `/api/blog/asset-folders`, `/api/desk/files`, `/api/desk/folders`. Panel commands menu (File) offers: New Post, New Spreadsheet, Import Markdown, Upload Image, Refresh.

#### Architecture

Every API item (post, asset, folder, file) is normalized into a unified **ExplorerNode** before rendering. This replaces the old hardcoded per-type rendering.

**ExplorerNode** (`node.ts`) — unified tree item interface:

| Field | Description |
|-------|-------------|
| `id`, `parentId` | Flat tree addressing |
| `source` | `desk-file`, `desk-folder`, `blog-post`, `blog-folder`, `blog-asset`, `asset-folder`, `virtual` |
| `label`, `icon`, `isFolder` | Display |
| `capabilities` | `Set<NodeCapability>` — drives context menu |
| `aiContext`, `sortKey`, `badge`, `subtitle` | Optional metadata |

**Adapters** (`adapters/`) normalize raw API responses into `ExplorerNode[]`:

| Adapter | Input | Capabilities |
|---------|-------|--------------|
| `blog-posts.ts` | `PostListItem[]` | open, open-new-panel, rename, move, ai-context, export-markdown, delete |
| `blog-assets.ts` | `AssetListItem[]` | open, open-new-panel, rename, move, insert-into-document, copy-url, delete |
| `desk-files.ts` | `FileListItem[]` + `FolderListItem[]` | spreadsheet files: open, open-new-panel, rename, duplicate, move, ai-context, delete; markdown and record files: same minus duplicate; folders: rename, move, delete, new-folder, new-spreadsheet, new-record |

Virtual root nodes (`blog/`, `assets/`, `images/`, `data/`) are created by the adapters.

**ExplorerState** (`explorer.state.svelte.ts`) — reactive flat `Map<string, ExplorerNode>` with `$state`:

- O(1) lookups: `getChildren(parentId)`, `getRoots()`
- Mutations: `toggleExpanded()`, `moveNode()` and `setAiContext()` (pending intents, confirmed or rejected one by one), `startRename/cancelRename`, `startDelete/cancelDelete`
- A refused action reports the server's message; a source that fails to load keeps the tree it had

**Context menu** (`context-menu-items.ts`) — capability-driven builder. Items only appear if `node.capabilities` includes the matching key. Groups: Open → AI Context → Edit → Type-specific → Create → Destructive.

**TreeNode.svelte** — recursive component rendering any `ExplorerNode`. Handles: expand/collapse, context menu, inline rename (input swap), inline delete confirmation strip, AI context pin icon (hover-reveal, persistent when pinned), drag-and-drop. On coarse pointers a permanent 44px kebab per row opens the same capability-driven menu (hover and right-click don't exist on touch).

**ExplorerTree.svelte** — thin root iterator. Renders `<TreeNode>` for each `state.getRoots()` item. Handles keyboard navigation (F2 renames the row the cursor is on) and upload state.

#### AI Context Pinning

- **Desk files**: persisted server-side via `PUT /api/desk/files/:id` with `{ aiContext: boolean }`
- **Blog posts**: client-side only (pin state in ExplorerState, no DB column)
- Pin icon is hover-reveal; stays visible (primary color) when pinned
- Context menu: "Pin to AI Context" / "Unpin from AI Context"

### File Structure

```
#lib/components/desk/
  DockLayout.svelte                 # Root: tree render, focus followers, mobile branch (mobileChrome prop)
  DockNode.svelte / DockLeaf.svelte # Recursive split render / leaf with tab bar + kebab
  DockTabBar.svelte, DockLeafMenu.svelte, DockResizeHandle.svelte, DockDropOverlay.svelte
  DockActivityBar.svelte            # Desktop panel-type rail
  DockMobileView.svelte             # Keep-alive panel stack + empty-state recovery grid
  DockMobileTabs.svelte             # Mobile: top tab strip of open instances
  DockMobileControls.svelte         # Mobile: bottom-right pill (commands | panels+count)
  DockMobilePanelsDrawer.svelte     # Mobile: left drawer — panel types + open instances + workspaces
  DockMobileCommandsDrawer.svelte   # Mobile: bottom sheet rendering composePanelMenus()
  DockMobileBar.svelte              # Legacy bottom bar (mobileChrome="bar", dock showcase)
  dock.state.svelte.ts              # Split-tree state, total focus derivation, focusSeq
  dock.operations.ts                # Pure tree math (split/remove/move) — purity-tested
  dock.persistence.ts               # localStorage lane for DockLayoutState
  deferred-write.ts                 # Debounced browser write, delivered early on page exit
  panel-actions.ts                  # focusPanel/openOrCycle/togglePanelType — the single focus writer
  panel-menus.state.svelte.ts       # Context-scoped per-instance menu registry
  compose-menus.ts / view-menu.ts   # composePanelMenus() + buildViewMenu() shared desktop/mobile
  dock-mobile.state.svelte.ts       # Mobile surface discriminator ('panels'|'commands'|null)
  desk-bus.svelte.ts                # DeskBus with DeskEvents interface
  desk-context.state.svelte.ts      # Velo page-context bridge (+ .pure.ts testable half)
  dispatch-desk-effect.ts           # AI effect dispatcher over the EffectActions facade
  io-log.state.svelte.ts            # I/O Log panel state (AI effect audit trail)
  workspace.state.svelte.ts         # Named workspaces (DB lane) + capture/switch
  desk-settings.state.svelte.ts     # Desk preferences (+ persistence/types)

#lib/state/visual-viewport.svelte.ts # Soft-keyboard watcher → --keyboard-inset + data-keyboard on <html>

#lib/server/desk/                  # File registry domain + DockLayoutState schemas (+ parity test)

#lib/components/desk/panels/explorer/
  ExplorerPanel.svelte              # Orchestrator: fetch, adapt, dispatch
  ExplorerTree.svelte               # Thin root iterator + keyboard shortcuts
  ExplorerPreview.svelte            # Asset preview: inline pane (desktop) / bottom sheet (mobile)
  TreeNode.svelte                   # Recursive node: context menu, rename, delete, DnD
  explorer.state.svelte.ts          # Flat Map state with $state reactivity
  context-menu-items.ts             # Capability-driven menu builder
  node.ts                           # ExplorerNode interface, NodeCapability, NodeSource
  types.ts                          # PostListItem, AssetListItem, FileListItem, FolderListItem, UploadingItem
  adapters/
    index.ts                        # Barrel export
    blog-posts.ts                   # PostListItem → ExplorerNode
    blog-assets.ts                  # AssetListItem → ExplorerNode
    desk-files.ts                   # FileListItem + FolderListItem → ExplorerNode

#lib/desk/layout.types.ts      # LayoutNode/DockLayoutState types
#lib/desk/panels.ts            # Panel type declarations
```

## Pattern-registry findings for the Desk refactor

Recorded by the Pattern Ontology Engineering review (2026-11-29). D-14 keeps Desk relationships out of
the registry until the refactor settles them; these are the code facts the refactor should resolve,
not edits to make now.

- **Panel menus:** `ExplorerPanel` and `SpreadsheetPanel` call `getPanelMenus` (desk-panel-menus), but no
  registry record says they compose it.
- **Markdown editor:** `src/lib/components/desk/panels/editor/EditorPanel.svelte` imports
  `#lib/components/desk/file-panel.ts`, so the markdown-editor record (CodeMirror editing, slash commands) is
  coded as a Desk panel although its record has no Desk relationship. Its CodeMirror part looks separable;
  the refactor decides whether it is a Desk panel or a standalone editor the Desk hosts.

Source: `docs/blueprint/architecture/pattern-ontology-engineering/slice-4-1.md` §5 and §12.
