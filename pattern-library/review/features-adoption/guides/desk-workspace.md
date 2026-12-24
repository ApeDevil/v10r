# Desk workspace: adoption guide

Read `blank-project.md` first. No package, database, bus or menu is needed for panels in a browser.

**Core files**

| File | Take |
|---|---|
| `src/lib/desk/layout.types.ts` | `LayoutNode`, `SplitNode`, `LeafNode`, `PanelDefinition` |
| `src/lib/components/desk/dock.operations.ts` | The tree functions, without imports besides the types |
| `src/lib/components/desk/dock.state.svelte.ts` | State and the derived focus |
| `src/lib/components/desk/panel-actions.ts` | `focusPanel`; not `splitFocused`, see 3 |
| `src/lib/components/desk/dock.persistence.ts` | Reading stored state with a shape check |
| `DockNode.svelte`, `DockResizeHandle.svelte` in the same folder | Drawing the tree and the divider |

`DockLayout.svelte`, `DockLeaf.svelte` and `DockTabBar.svelte` pull in the whole app. Write these three yourself, about 100 lines together.

**Must hold**

1. The page is not rendered on the server: `export const ssr = false`. The arrangement exists only in the browser.
2. One focused panel, derived and never stored as truth: the stored leaf if it still has tabs, else the first leaf with tabs, else none.
   Every way to open or choose a panel goes through one function that activates the tab and focuses its leaf.
3. `splitFocused` makes a second copy of the panel. To move it: `dock.movePanel(id, { leafId, zone: 'right' })`, then `focusPanel(dock, id)`.
4. Moving a panel builds its component anew. What the user typed must live outside the panel: a field of the workspace, not of the component.
5. Close removes an empty leaf and gives its place to the neighbour. With everything closed the open buttons still work.
6. Store the arrangement under one key per workspace. v10r writes 300 ms after a change and loses the last one on a quick reload:
   write at once, or also on `pagehide`. An arrangement with everything closed is valid; v10r replaces it by the first one.
7. Check stored state before use: `null`, a list, a wrong tree, a tab without a panel. Anything wrong means the first arrangement.
8. A phone shows the focused panel only, from the same tree. It may focus, open and close; it never splits or resizes.
9. All state is made per workspace and handed down by context. A module-level `$state` joins two workspaces on one page.

**The divider** is a focusable `role="separator"` with `aria-orientation`, `aria-valuenow`, `aria-valuemin`, `aria-valuemax`, a name and arrow keys
(v10r's says `slider`). Size the panes with `flex: <share> 1 0`; two percentages of `flex-basis` plus the divider are wider than the row.

**Only for more**: the database and the "same schema" rule when signed-in users keep layouts, `desk-bus.svelte.ts` when panels talk without a common
owner, menus and effects when an AI drives the desk.

**Added from the retest, not tried by a worker again**

- Imports to drop: `animation-frame-coalescer.ts` and `cn.ts` in `DockResizeHandle.svelte`, `file-panel.ts` in `panel-actions.ts`.
- The close button stands beside the tab, not inside it, and arrow keys move between tabs. v10r's tab bar does neither.
- After a close, put the keyboard focus on the next tab or an open button; otherwise it falls to the page.
- `addPanel` without a target opens in the first leaf, not in the focused one. Choose.
- The stored tree also needs refusing when a panel is in two leaves, an id occurs twice, or a share is negative.
