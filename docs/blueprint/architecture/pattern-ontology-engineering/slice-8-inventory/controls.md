# Inventory 1 — native interactive controls (Slice 8)

Read-only inventory of `/home/user/v10r` (working tree as of 2026-11-30). Nothing in the repo was changed.

## Method (observed)

- **Syntax-aware scan**, not regex: `scan-controls.mjs` (an investigation prototype kept with the review package, `poe-slice-8/scanners/`, not in the repository) loads `svelte/compiler` from the repo's own `node_modules` (svelte **5.57.2**, `parse(src, { modern: true })`) and walks every `RegularElement`/`SvelteElement` in **all 626 `.svelte` files under `src/`**. **0 parse errors**, ~1.6 s wall time for the whole tree.
- Matched: `<button>`, `<input>` (every `type`), `<select>`, `<textarea>`, any element with `role="button"` or another widget role (`tab`, `option`, `radio`, `slider`, …), and `contenteditable`.
- Cross-check: `grep '<button' src/**/*.svelte` gives 178 lines; the AST gives **176** `<button>` elements. The 2 extra grep hits are prose: a JSDoc comment (`StylePicker.svelte:8` "Cards are raw <button>s …") and one more comment/string. The earlier "178 raw buttons" figure counted comments. **That is the main argument for an AST gate.**
- `contenteditable`: **0** elements. It only shows up in `closest('…[contenteditable]')` selector strings (FlowDiagram, ComposeView, architecture/design). `<a role="button">`: **0**. `role="button"` on non-buttons: 1 `<span>` (DockTabBar) and 4 SVG `<g>` (graph nodes).
- Classification is per occurrence: rules keyed by `file:line` in `classify.mjs`, with a regex fallback only for icon-only close/toggle buttons. I checked the fallback hits one by one. 0 were left unclassified.

## Components that actually exist (observed, `src/lib/components/primitives/index.ts`)

| native element | existing component(s) | gap observed |
|---|---|---|
| `<button>` | `Button` (variants default/primary/secondary/outline/ghost/destructive; sizes sm/md/lg/**icon** = fixed `h-10 w-10`), `Toggle`, `ToggleGroup`, `TagSelectable`, `Tabs` (bits-ui), `Carousel` controls | **No `IconButton`**: `size="icon"` is 40 px, and every variant lifts `translate: 0 -2px` on hover (`Button.svelte` style block). No `link` variant. No `SplitButton`, no `Breadcrumb`, no list-row/menu-row button. |
| `<input type=text…>` | `Input`, `TagInput` (composite), `Combobox`, `OklchColorInput` | No inline-edit (rename) field, no `DateInput`/`DateTimeInput` (a `Calendar` exists but no field wrapper), no `FileInput`. |
| `<input type=checkbox>` | `Checkbox`, `Switch` | Checkbox has no indeterminate support (documented exception). |
| `<input type=radio>` | none | **No `RadioGroup`.** `ToggleGroup type=single` is the nearest. |
| `<input type=range>` | `Slider` (bits-ui) | — |
| `<select>` | `Select` (bits-ui; `value: string` only; **no `name` prop**) | Cannot take part in a native GET `<form>`, and cannot bind a number (documented exception). |
| `<textarea>` | `Textarea` | — |

Documented exceptions (`docs/blueprint/design/components.md:66-73`): `input[type=hidden]`; checkbox in table rows; `<select>` binding a number; "custom interactive regions (palette cards, sort headers)". **Not documented, but treated as justified here:** honeypot fields, sr-only file inputs behind a `Button`, the `{...props}` trigger child of a headless DropdownMenu, controls inside a primitive, and a dev-only keyboard diagnostic page.

## Class totals

| class | all | excl. 175 `input[type=hidden]` |
|---|---|---|
| 1 legitimate component primitive | 17 | 17 |
| 2 justified low-level / documented exception | 225 | 50 |
| 3 specialized visualization / interaction | 22 | 22 |
| 4 existing component should have been reused | 65 | 65 |
| 5 missing reusable component | 99 | 99 |
| 6 architectural violation (other) | 0 | 0 |
| **total** | **428** | **253** |

Of the 176 `<button>` elements: class 1 = 7, 2 = 28, 3 = 12, 4 = 45, 5 = 84.

**Class 4 by reuse target (65):** Button 22 (labeled actions 17, `size=sm` 4, `size=icon` 1) · Tabs 13 · Input 9 · TagSelectable/ToggleGroup chips 9 · Select 4 (all GET-filter forms: they need `Select` to gain `name` first) · Checkbox/Switch/Toggle 4 · Slider 2 · Textarea 2.

**Class 5 by missing component (99):** IconButton **46** (close/dismiss/expand/zoom/kebab/theme/sidebar triggers, in 30+ files) · link-style text button **14** · ListRow / menu-row button **12** (10 of them in Desk mobile drawers) · FileInput 5 · SwatchPicker 5 · InlineEditInput 4 · Date/DateTimeInput 4 · RadioGroup 3 · Breadcrumb 3 · SplitButton 3.

**Inference:** class 6 is empty because almost every raw control either matches a documented exception or has an identifiable missing or reusable component. The real debt is **the 99 class-5 controls**, which point to about 10 components the library lacks. **IconButton alone covers almost half.** Class 4 (65) can be fixed mechanically once `Select` gains `name` and `Button` gains a lift-free compact `icon` size.

Desk-owned occurrences (`src/lib/components/desk/**`): 59 of the 253 non-hidden. All of them should be coordinated with the Desk refactor (D-14), whether or not their row says so.

## Gate feasibility (syntax-aware vs regex)

Observed:
- `svelte/compiler` `parse` is available at `node_modules/svelte` (5.57.2, `exports["./compiler"]`). It parses every `.svelte` file in `src/` without error, in about 1.6 s. The repo already imports it at `src/lib/components/composites/generative-surface/generative-surface.render.test.ts`, `src/lib/server/mcp/snippet/engine.test.ts` and `src/lib/showcases/ax/demo.test.ts`.
- The AST gives the element name, a static `type`/`role`, spreads (`{...props}`) and the exact `start` offset, which converts to a line. Comments, `<script>` strings and markdown code fences are never counted.
- A regex gate miscounts: it hits the comment in `StylePicker.svelte:8`, cannot tell `type="hidden"` on a multi-line tag, and cannot see `{...props}` trigger children.

Proposal (inference): `src/lib/components/component-first.gate.test.ts` (vitest, like `architecture.gate.test.ts`):
1. Walk `src/**/*.svelte` with `parse`. Collect native `button|input|select|textarea`, `[role=button]` and `[contenteditable]`.
2. Auto-allow: anything under `src/lib/components/primitives/<x>/` whose element is that primitive's own root (class 1); `input[type=hidden]`; elements whose attributes include a spread from a snippet `props` argument (headless trigger child).
3. Everything else must match an entry in an **exception list with stated counts** (below). A file whose count goes **up** fails (ratchet). A count going **down** fails with "lower the count", so the list never goes stale.
4. Positive control: a fixture `.svelte` string with a raw `<button>` must be reported. Negative controls: the same string with `type="hidden"` input, a `<!-- <button> -->` comment, and a `{...props}` trigger child must not be reported.

Exception-list format, one entry per file and element, with the count stated (`component-first.exceptions.ts`):

```ts
export const COMPONENT_FIRST_EXCEPTIONS: readonly ComponentFirstException[] = [
  { file: 'src/lib/components/desk/DockTabBar.svelte', element: 'span[role=button]', count: 1,
    class: 'justified', reason: 'close affordance nested in a tab <button>; nested interactive content is invalid' },
  { file: 'src/routes/[[locale=locale]]/(public)/showcases/ui/tables/_sections/CartographSection.svelte',
    element: 'input[type=checkbox]', count: 2, class: 'documented', reason: 'table-row checkbox, indeterminate' },
  { file: 'src/lib/components/viz/graph/dag/DagGraph.svelte', element: 'g[role=button]', count: 1,
    class: 'specialized', reason: 'SVG graph node' },
  // class 4/5 entries carry `target: 'IconButton'` and are the burn-down list, not permanent
  { file: 'src/lib/components/shell/ShortcutsDialog.svelte', element: 'button', count: 1,
    class: 'debt', target: 'IconButton', reason: 'icon-only close; IconButton missing' },
];
```

`class: 'debt'` entries (164 today = 65 + 99) are the burn-down list. `documented | justified | specialized` entries (72 = 50 + 22, minus the auto-allowed) are permanent and need a reason. The doc table at `components.md:66` should be generated from, or checked against, the `documented` entries so the claim and the enforcement match.

## Detail tables (generated by classify.mjs)

### By element

| element | count |
|---|---|
| `input[hidden]` | 175 |
| `button` | 88 |
| `button[button]` | 85 |
| `input[text]` | 17 |
| `input[checkbox]` | 11 |
| `input[file]` | 10 |
| `select` | 7 |
| `textarea` | 6 |
| `input[range]` | 5 |
| `input` | 4 |
| `g` | 4 |
| `button[submit]` | 3 |
| `div` | 2 |
| `input[number]` | 2 |
| `input[radio]` | 2 |
| `input[date]` | 2 |
| `input[datetime-local]` | 2 |
| `input[search]` | 1 |
| `a` | 1 |
| `span` | 1 |

### Missing components (class 5) by proposed component

| proposed component | occurrences |
|---|---|
| IconButton | 45 |
| link-style text button | 14 |
| ListRow | 8 |
| FileInput/FilePicker | 5 |
| InlineEditInput | 4 |
| SwatchPicker | 4 |
| Breadcrumb | 3 |
| SplitButton | 3 |
| ListRow/pill | 2 |
| RadioGroup | 2 |
| DateInput | 2 |
| DateTimeInput | 2 |
| RadioGroup/SwatchPicker | 1 |
| menu/list row button | 1 |
| ListRow / listbox option | 1 |
| disclosure caret | 1 |
| RadioGroup / segmented | 1 |

### Reuse targets (class 4) by existing component

| existing component | occurrences |
|---|---|
| Button | 17 |
| Tabs | 11 |
| Input | 7 |
| Button size=sm | 4 |
| Select | 4 |
| TagSelectable | 3 |
| ToggleGroup | 3 |
| Slider | 2 |
| Textarea | 2 |
| TagSelectable / Tag | 2 |
| Checkbox | 2 |
| Input type=number | 2 |
| Tabs or ToggleGroup | 2 |
| Checkbox or Switch | 1 |
| Toggle / Switch | 1 |
| ToggleGroup / TagSelectable | 1 |
| Button size=icon | 1 |

### Per-file counts

`C/` = src/lib/components/, `R/` = src/routes/[[locale=locale]]/. Columns are classes 1-6.

| file | total | c1 | c2 | c3 | c4 | c5 | c6 |
|---|---|---|---|---|---|---|---|
| C/3d/ModelViewer.svelte | 1 |  |  |  |  | 1 |  |
| C/3d/PartInfoPanel.svelte | 1 |  |  |  |  | 1 |  |
| C/3d/PartPhotoGallery.svelte | 3 |  | 1 |  |  | 2 |  |
| C/3d/SceneCard.svelte | 1 |  | 1 |  |  |  |  |
| C/3d/ViewerOverlay.svelte | 2 |  |  | 2 |  |  |  |
| C/3d/customizer/AccessoryPicker.svelte | 1 |  |  |  | 1 |  |  |
| C/3d/customizer/CustomizerPanel.svelte | 2 |  |  |  | 1 | 1 |  |
| C/3d/customizer/MaterialPicker.svelte | 1 |  |  |  |  | 1 |  |
| C/3d/customizer/MorphTargetSliders.svelte | 1 |  |  |  | 1 |  |  |
| C/3d/customizer/PartToggleList.svelte | 1 |  |  |  | 1 |  |  |
| C/3d/customizer/PresetBar.svelte | 1 |  | 1 |  |  |  |  |
| C/admin/LiveFeed.svelte | 2 |  |  |  | 2 |  |  |
| C/blog/embeds/SceneEmbed.svelte | 2 |  |  | 1 |  | 1 |  |
| C/composites/alert/Alert.svelte | 1 |  |  |  |  | 1 |  |
| C/composites/chatbot/ChatInput.svelte | 1 |  |  |  | 1 |  |  |
| C/composites/chatbot/Chatbot.svelte | 8 |  | 1 |  |  | 7 |  |
| C/composites/chatbot/PlanCard.svelte | 2 |  |  |  | 2 |  |  |
| C/composites/command-palette/CommandPalette.svelte | 2 |  |  |  |  | 2 |  |
| C/composites/gallery-card/GalleryCard.svelte | 2 |  | 1 |  |  | 1 |  |
| C/composites/nav-section/NavSection.svelte | 1 |  |  |  | 1 |  |  |
| C/composites/nav-tab/NavTab.svelte | 1 | 1 |  |  |  |  |  |
| C/composites/notifications/NotificationCard.svelte | 1 |  |  |  |  | 1 |  |
| C/composites/notifications/NotificationFilters.svelte | 1 |  |  |  | 1 |  |  |
| C/composites/reorderable-panes/PaneTabBar.svelte | 1 |  |  | 1 |  |  |  |
| C/composites/selection-bar/SelectionBar.svelte | 2 |  |  |  | 1 | 1 |  |
| C/composites/step-up-dialog/StepUpDialog.svelte | 1 |  |  |  |  | 1 |  |
| C/composites/tag-input/TagInput.svelte | 1 | 1 |  |  |  |  |  |
| C/composites/toast/ToastContainer.svelte | 1 |  |  |  |  | 1 |  |
| C/desk/DeskPreferencesDialog.svelte | 1 |  |  |  | 1 |  |  |
| C/desk/DockActivityBar.svelte | 2 |  |  |  |  | 2 |  |
| C/desk/DockMobileBar.svelte | 1 |  |  |  |  | 1 |  |
| C/desk/DockMobileCommandsDrawer.svelte | 1 |  |  |  |  | 1 |  |
| C/desk/DockMobileControls.svelte | 2 |  |  |  |  | 2 |  |
| C/desk/DockMobilePanelsDrawer.svelte | 7 |  |  |  |  | 7 |  |
| C/desk/DockMobileTabs.svelte | 1 |  |  |  | 1 |  |  |
| C/desk/DockMobileView.svelte | 1 |  |  |  | 1 |  |  |
| C/desk/DockResizeHandle.svelte | 1 |  |  | 1 |  |  |  |
| C/desk/DockTabBar.svelte | 2 |  | 1 | 1 |  |  |  |
| C/desk/WorkspaceZone.svelte | 10 |  |  | 1 | 3 | 6 |  |
| C/desk/panels/bot/BotProviderSection.svelte | 2 |  | 1 |  |  | 1 |  |
| C/desk/panels/bot/BotStorageSection.svelte | 3 |  | 1 |  |  | 2 |  |
| C/desk/panels/bot/ChatPanel.svelte | 1 |  |  |  | 1 |  |  |
| C/desk/panels/editor/EditorPanel.svelte | 1 |  |  |  |  | 1 |  |
| C/desk/panels/editor/MarkdownSource.svelte | 1 |  |  | 1 |  |  |  |
| C/desk/panels/editor/MetadataDrawer.svelte | 4 |  |  |  | 4 |  |  |
| C/desk/panels/explorer/ExplorerBreadcrumb.svelte | 1 |  |  |  |  | 1 |  |
| C/desk/panels/explorer/ExplorerPanel.svelte | 5 |  | 2 |  | 2 | 1 |  |
| C/desk/panels/explorer/ExplorerPreview.svelte | 1 |  |  |  |  | 1 |  |
| C/desk/panels/explorer/MoveToDialog.svelte | 2 |  |  |  | 1 | 1 |  |
| C/desk/panels/explorer/TreeNode.svelte | 7 |  |  | 2 | 2 | 3 |  |
| C/desk/panels/spreadsheet/SpreadsheetFormulaBar.svelte | 1 |  |  | 1 |  |  |  |
| C/desk/panels/spreadsheet/SpreadsheetGrid.svelte | 1 |  |  | 1 |  |  |  |
| C/primitives/button/Button.svelte | 1 | 1 |  |  |  |  |  |
| C/primitives/carousel/Carousel.svelte | 4 |  | 4 |  |  |  |  |
| C/primitives/checkbox/Checkbox.svelte | 1 | 1 |  |  |  |  |  |
| C/primitives/color-input/OklchColorInput.svelte | 5 | 5 |  |  |  |  |  |
| C/primitives/combobox/Combobox.svelte | 1 |  | 1 |  |  |  |  |
| C/primitives/input/Input.svelte | 1 | 1 |  |  |  |  |  |
| C/primitives/tag/Tag.svelte | 1 | 1 |  |  |  |  |  |
| C/primitives/tag/TagSelectable.svelte | 1 | 1 |  |  |  |  |  |
| C/primitives/textarea/Textarea.svelte | 1 | 1 |  |  |  |  |  |
| C/primitives/toggle-group/ToggleGroup.svelte | 1 | 1 |  |  |  |  |  |
| C/primitives/toggle/Toggle.svelte | 1 | 1 |  |  |  |  |  |
| C/primitives/virtual-list/VirtualList.svelte | 1 | 1 |  |  |  |  |  |
| C/shell/AnnouncementBanner.svelte | 1 |  |  |  |  | 1 |  |
| C/shell/ConsentBanner.svelte | 1 |  |  |  |  | 1 |  |
| C/shell/DiceRollButton.svelte | 1 |  |  |  | 1 |  |  |
| C/shell/Footer.svelte | 1 |  |  |  |  | 1 |  |
| C/shell/NavItem.svelte | 1 | 1 |  |  |  |  |  |
| C/shell/PairingStrip.svelte | 2 |  |  |  |  | 2 |  |
| C/shell/ShortcutsDialog.svelte | 1 |  |  |  |  | 1 |  |
| C/shell/SidebarDrawer.svelte | 1 |  |  |  |  | 1 |  |
| C/shell/SidebarTriggers.svelte | 2 |  |  |  |  | 2 |  |
| C/shell/ThemeToggle.svelte | 1 |  |  |  |  | 1 |  |
| C/shell/VelyMinimizedBubble.svelte | 1 |  |  |  |  | 1 |  |
| C/shell/session/SessionWarningBanner.svelte | 3 |  |  |  | 2 | 1 |  |
| C/showcases/cycle/CycleDetail.svelte | 3 |  |  |  | 3 |  |  |
| C/showcases/cycle/CycleVizCard.svelte | 1 |  |  |  |  | 1 |  |
| C/style/CascadePrompt.svelte | 1 |  |  |  | 1 |  |  |
| C/style/StylePicker.svelte | 4 |  | 3 |  |  | 1 |  |
| C/viz/chart/treemap/Treemap.svelte | 2 |  |  |  |  | 2 |  |
| C/viz/graph/_shared/SvgGraphContainer.svelte | 3 |  |  |  |  | 3 |  |
| C/viz/graph/dag/DagGraph.svelte | 1 |  |  | 1 |  |  |  |
| C/viz/graph/knowledge/KnowledgeFilters.svelte | 4 |  |  |  | 4 |  |  |
| C/viz/graph/knowledge/KnowledgeGraph.svelte | 1 |  |  |  | 1 |  |  |
| C/viz/graph/network/NetworkGraph.svelte | 1 |  |  | 1 |  |  |  |
| C/viz/graph/sankey/SankeyDiagram.svelte | 1 |  |  | 1 |  |  |  |
| C/viz/graph/tree/TreeGraph.svelte | 1 |  |  | 1 |  |  |  |
| C/viz/timeline/Waterfall.svelte | 1 |  |  | 1 |  |  |  |
| src/routes/(dev)/keyboard-diagnostics/+page.svelte | 3 |  | 3 |  |  |  |  |
| R/(public)/+page.svelte | 3 |  | 1 |  |  | 2 |  |
| R/(public)/feedback/+page.svelte | 8 |  | 8 |  |  |  |  |
| R/(public)/showcases/3d/animated-scene/+page.svelte | 1 |  |  |  | 1 |  |  |
| R/(public)/showcases/3d/compose/_components/ComposeView.svelte | 1 |  | 1 |  |  |  |  |
| R/(public)/showcases/abuse/captcha/+page.svelte | 1 |  |  |  | 1 |  |  |
| R/(public)/showcases/ai/_components/TurnTree.svelte | 1 |  |  |  |  | 1 |  |
| R/(public)/showcases/ai/_components/turn-graph/TurnGraphFlowNode.svelte | 1 |  |  | 1 |  |  |  |
| R/(public)/showcases/ai/_components/turn-graph/TurnGraphGroupNode.svelte | 1 |  |  | 1 |  |  |  |
| R/(public)/showcases/ai/_components/turn-graph/TurnGraphList.svelte | 2 |  | 1 |  |  | 1 |  |
| R/(public)/showcases/analytics/_components/DateRangePresets.svelte | 1 |  |  |  |  | 1 |  |
| R/(public)/showcases/cycle/ai/+page.svelte | 1 |  | 1 |  |  |  |  |
| R/(public)/showcases/cycle/api/+page.svelte | 1 |  | 1 |  |  |  |  |
| R/(public)/showcases/cycle/form/+page.svelte | 1 |  | 1 |  |  |  |  |
| R/(public)/showcases/db/cache/ephemeral/+page.svelte | 2 |  | 2 |  |  |  |  |
| R/(public)/showcases/db/cache/patterns/+page.svelte | 29 |  | 29 |  |  |  |  |
| R/(public)/showcases/db/graph/traversal/+page.svelte | 5 |  | 4 | 1 |  |  |  |
| R/(public)/showcases/db/relational/mutability/+page.svelte | 9 |  | 9 |  |  |  |  |
| R/(public)/showcases/db/storage/objects/+page.svelte | 3 |  | 3 |  |  |  |  |
| R/(public)/showcases/db/storage/transfer/+page.svelte | 8 |  | 5 |  | 2 | 1 |  |
| R/(public)/showcases/external-service/+page.svelte | 8 |  | 8 |  |  |  |  |
| R/(public)/showcases/forms/advanced/edit/+page.svelte | 2 |  | 2 |  |  |  |  |
| R/(public)/showcases/forms/advanced/reset/+page.svelte | 1 |  |  |  | 1 |  |  |
| R/(public)/showcases/forms/auth/_sections/CipherSection.svelte | 1 |  |  | 1 |  |  |  |
| R/(public)/showcases/forms/basics/settings/+page.svelte | 3 |  | 3 |  |  |  |  |
| R/(public)/showcases/forms/patterns/dependent/+page.svelte | 3 |  | 3 |  |  |  |  |
| R/(public)/showcases/forms/patterns/wizard/+page.svelte | 12 |  | 12 |  |  |  |  |
| R/(public)/showcases/mcp/_components/VizDemoCard.svelte | 3 |  |  |  | 3 |  |  |
| R/(public)/showcases/name-check/+page.svelte | 5 |  | 5 |  |  |  |  |
| R/(public)/showcases/notifications/send/+page.svelte | 3 |  | 3 |  |  |  |  |
| R/(public)/showcases/toolkits/image-kit/+page.svelte | 1 |  |  |  |  | 1 |  |
| R/(public)/showcases/toolkits/image-kit/_components/CropStudio.svelte | 1 |  |  | 1 |  |  |  |
| R/(public)/showcases/toolkits/image-metadata/+page.svelte | 9 |  | 7 |  | 1 | 1 |  |
| R/(public)/showcases/ui/+layout.svelte | 1 |  |  |  |  | 1 |  |
| R/(public)/showcases/ui/menus/_sections/OverflowSection.svelte | 4 |  | 3 |  |  | 1 |  |
| R/(public)/showcases/ui/menus/_sections/SelectionBarSection.svelte | 2 |  | 2 |  |  |  |  |
| R/(public)/showcases/ui/tables/_sections/CartographSection.svelte | 4 |  | 4 |  |  |  |  |
| R/(public)/showcases/ui/tables/_sections/FolioSection.svelte | 1 |  | 1 |  |  |  |  |
| R/(public)/showcases/ui/tables/_sections/LedgerSection.svelte | 1 |  | 1 |  |  |  |  |
| R/(public)/showcases/ui/tables/_sections/ObservatorySection.svelte | 2 |  | 2 |  |  |  |  |
| R/(public)/showcases/ui/tables/_sections/SpecimenSection.svelte | 2 |  | 2 |  |  |  |  |
| R/(public)/showcases/ui/typography/+page.svelte | 2 |  |  |  | 2 |  |  |
| R/(public)/showcases/ui/typography/_components/FontPicker.svelte | 8 |  | 4 |  | 4 |  |  |
| R/(public)/showcases/ui/typography/_components/FontPreview.svelte | 2 |  |  |  | 2 |  |  |
| R/(public)/showcases/viz/_components/VizDemoCard.svelte | 3 |  |  |  | 3 |  |  |
| R/(public)/showcases/workers/_components/ThreadDemo.svelte | 1 |  |  |  |  | 1 |  |
| R/(public)/studio/architecture/_components/DraftsPanel.svelte | 1 |  | 1 |  |  |  |  |
| R/account/connections/+page.svelte | 1 |  | 1 |  |  |  |  |
| R/account/notifications/settings/+page.svelte | 1 |  |  |  |  | 1 |  |
| R/account/security/+page.svelte | 1 |  | 1 |  |  |  |  |
| R/account/settings/+page.svelte | 9 |  | 9 |  |  |  |  |
| R/admin/+layout.svelte | 1 |  |  |  |  | 1 |  |
| R/admin/access/authors/+page.svelte | 4 |  | 4 |  |  |  |  |
| R/admin/access/requests/+page.svelte | 2 |  | 2 |  |  |  |  |
| R/admin/ai/models/+page.svelte | 7 |  | 7 |  |  |  |  |
| R/admin/ai/peers/+page.svelte | 10 |  | 10 |  |  |  |  |
| R/admin/ai/retrieval/+page.svelte | 2 |  | 2 |  |  |  |  |
| R/admin/audit/+page.svelte | 4 |  |  |  | 1 | 3 |  |
| R/admin/cache/+page.svelte | 1 |  | 1 |  |  |  |  |
| R/admin/content/comments/+page.svelte | 4 |  | 3 |  | 1 |  |  |
| R/admin/content/posts/+page.svelte | 6 |  | 6 |  |  |  |  |
| R/admin/content/tags/+page.svelte | 16 |  | 8 |  |  | 8 |  |
| R/admin/feedback/[id]/+page.svelte | 4 |  | 4 |  |  |  |  |
| R/admin/feedback/[id]/DevelopmentPanel.svelte | 3 |  | 3 |  |  |  |  |
| R/admin/jobs/+page.svelte | 2 |  | 2 |  |  |  |  |
| R/admin/name-check/+page.svelte | 5 |  | 5 |  |  |  |  |
| R/admin/notifications/+page.svelte | 6 |  | 1 |  | 2 | 3 |  |
| R/admin/users/+page.svelte | 5 |  | 5 |  |  |  |  |
| R/auth/authorize/+page.svelte | 1 |  | 1 |  |  |  |  |
| R/auth/verify/+page.svelte | 2 |  |  |  | 1 | 1 |  |

### Per-occurrence table (excluding the 175 `input[type=hidden]`, all class 2 - per-file counts above)

| file:line | element | class | component to reuse / reason |
|---|---|---|---|
| C/3d/ModelViewer.svelte:235 | `input[type=file]` | 5 | FileInput/FilePicker (missing; 5 visible styled native file controls) |
| C/3d/PartInfoPanel.svelte:22 | `button[type=button]` | 5 | IconButton (missing; nearest Button size="icon" is fixed 40px with lift-hover, no compact/ghost-icon size) |
| C/3d/PartPhotoGallery.svelte:43 | `button[type=button]` | 2 | custom interactive region (thumbnail) |
| C/3d/PartPhotoGallery.svelte:76 | `button[type=button]` | 5 | IconButton (missing; nearest Button size="icon" is fixed 40px with lift-hover, no compact/ghost-icon size) |
| C/3d/PartPhotoGallery.svelte:79 | `button[type=button]` | 5 | IconButton (missing; nearest Button size="icon" is fixed 40px with lift-hover, no compact/ghost-icon size) |
| C/3d/SceneCard.svelte:47 | `button[type=button]` | 2 | custom interactive region (scene card) |
| C/3d/ViewerOverlay.svelte:42 | `button` | 3 | clip-plane control over 3D canvas |
| C/3d/ViewerOverlay.svelte:58 | `button` | 3 | clip-plane control over 3D canvas |
| C/3d/customizer/AccessoryPicker.svelte:22 | `input[type=checkbox]` | 4 | Checkbox or Switch |
| C/3d/customizer/CustomizerPanel.svelte:47 | `button` | 5 | IconButton (missing; nearest Button size="icon" is fixed 40px with lift-hover, no compact/ghost-icon size) |
| C/3d/customizer/CustomizerPanel.svelte:55 | `button` | 4 | Button (variant/size exist) |
| C/3d/customizer/MaterialPicker.svelte:20 | `button role=radio` | 5 | RadioGroup/SwatchPicker (missing) |
| C/3d/customizer/MorphTargetSliders.svelte:22 | `input[type=range]` | 4 | Slider |
| C/3d/customizer/PartToggleList.svelte:18 | `button` | 4 | Toggle / Switch (part visibility) |
| C/3d/customizer/PresetBar.svelte:15 | `button` | 2 | custom interactive region (preset card) |
| C/admin/LiveFeed.svelte:133 | `button[type=button]` | 4 | Button (variant/size exist) |
| C/admin/LiveFeed.svelte:169 | `input[type=search]` | 4 | Input (type=search) |
| C/blog/embeds/SceneEmbed.svelte:158 | `button` | 3 | 3D activation overlay (full-bleed hit area over canvas) |
| C/blog/embeds/SceneEmbed.svelte:171 | `button` | 5 | IconButton (missing; nearest Button size="icon" is fixed 40px with lift-hover, no compact/ghost-icon size) |
| C/composites/alert/Alert.svelte:57 | `button` | 5 | IconButton (missing; nearest Button size="icon" is fixed 40px with lift-hover, no compact/ghost-icon size) |
| C/composites/chatbot/ChatInput.svelte:86 | `textarea` | 4 | Textarea (autosize/keydown can pass through restProps) |
| C/composites/chatbot/Chatbot.svelte:170 | `button[type=button]` | 5 | IconButton (missing; nearest Button size="icon" is fixed 40px with lift-hover, no compact/ghost-icon size) |
| C/composites/chatbot/Chatbot.svelte:178 | `button[type=button]` | 5 | IconButton (missing; nearest Button size="icon" is fixed 40px with lift-hover, no compact/ghost-icon size) |
| C/composites/chatbot/Chatbot.svelte:186 | `button[type=button]` | 5 | IconButton (missing; nearest Button size="icon" is fixed 40px with lift-hover, no compact/ghost-icon size) |
| C/composites/chatbot/Chatbot.svelte:194 | `button[type=button]` | 5 | IconButton (missing; nearest Button size="icon" is fixed 40px with lift-hover, no compact/ghost-icon size) |
| C/composites/chatbot/Chatbot.svelte:217 | `button[type=button]` | 2 | custom interactive region (conversation history row) |
| C/composites/chatbot/Chatbot.svelte:230 | `button[type=button]` | 5 | link-style text button (missing Button variant="link"); repeated text-link actions |
| C/composites/chatbot/Chatbot.svelte:236 | `button[type=button]` | 5 | link-style text button (missing Button variant="link"); repeated text-link actions |
| C/composites/chatbot/Chatbot.svelte:243 | `button[type=button]` | 5 | IconButton (missing; nearest Button size="icon" is fixed 40px with lift-hover, no compact/ghost-icon size) |
| C/composites/chatbot/PlanCard.svelte:254 | `button[type=button]` | 4 | Button (variant/size exist) |
| C/composites/chatbot/PlanCard.svelte:262 | `button[type=button]` | 4 | Button (variant/size exist) |
| C/composites/command-palette/CommandPalette.svelte:215 | `button` | 5 | link-style text button (missing Button variant="link"); repeated text-link actions |
| C/composites/command-palette/CommandPalette.svelte:260 | `button` | 5 | link-style text button (missing Button variant="link"); repeated text-link actions |
| C/composites/gallery-card/GalleryCard.svelte:109 | `button[type=button]` | 5 | IconButton (missing; nearest Button size="icon" is fixed 40px with lift-hover, no compact/ghost-icon size) |
| C/composites/gallery-card/GalleryCard.svelte:124 | `button[type=button]` | 2 | custom interactive region (thumbnail) |
| C/composites/nav-section/NavSection.svelte:123 | `button` | 4 | TagSelectable (scroll-spy chip; meta-chrome, low confidence) |
| C/composites/nav-tab/NavTab.svelte:75 | `a role=tab` | 1 | NavTab composite IS the link-tab wrapper (a role=tab) |
| C/composites/notifications/NotificationCard.svelte:60 | `button` | 5 | IconButton (missing; nearest Button size="icon" is fixed 40px with lift-hover, no compact/ghost-icon size) |
| C/composites/notifications/NotificationFilters.svelte:18 | `button` | 4 | ToggleGroup / TagSelectable (filter chips) |
| C/composites/reorderable-panes/PaneTabBar.svelte:183 | `button` | 3 | drag-to-reorder pane tab |
| C/composites/selection-bar/SelectionBar.svelte:39 | `button` | 4 | Button size=sm (bulk action) |
| C/composites/selection-bar/SelectionBar.svelte:54 | `button` | 5 | IconButton (missing; nearest Button size="icon" is fixed 40px with lift-hover, no compact/ghost-icon size) |
| C/composites/step-up-dialog/StepUpDialog.svelte:117 | `button[type=button]` | 5 | link-style text button (missing Button variant="link"); repeated text-link actions |
| C/composites/tag-input/TagInput.svelte:165 | `input[type=text]` | 1 | TagInput composite IS the tag-entry field wrapper |
| C/composites/toast/ToastContainer.svelte:57 | `button` | 5 | IconButton (missing; nearest Button size="icon" is fixed 40px with lift-hover, no compact/ghost-icon size) |
| C/desk/DeskPreferencesDialog.svelte:155 | `input` | 4 | Input; coordinate with Desk refactor |
| C/desk/DockActivityBar.svelte:68 | `button` | 5 | IconButton (missing; activity-bar toggle, aria-pressed); Desk refactor |
| C/desk/DockActivityBar.svelte:80 | `button` | 5 | IconButton (missing; nearest Button size="icon" is fixed 40px with lift-hover, no compact/ghost-icon size) |
| C/desk/DockMobileBar.svelte:61 | `button[type=button]` | 5 | menu/list row button (missing ListRow; nearest DropdownMenu/Command items); Desk refactor |
| C/desk/DockMobileCommandsDrawer.svelte:102 | `button[type=button]` | 5 | ListRow (missing); Desk refactor |
| C/desk/DockMobileControls.svelte:27 | `button[type=button]` | 5 | ListRow/pill (missing); Desk refactor |
| C/desk/DockMobileControls.svelte:38 | `button[type=button]` | 5 | ListRow/pill (missing); Desk refactor |
| C/desk/DockMobilePanelsDrawer.svelte:90 | `button[type=button]` | 5 | ListRow (missing); Desk refactor |
| C/desk/DockMobilePanelsDrawer.svelte:110 | `button[type=button]` | 5 | ListRow (missing); Desk refactor |
| C/desk/DockMobilePanelsDrawer.svelte:122 | `button[type=button]` | 5 | IconButton (missing; nearest Button size="icon" is fixed 40px with lift-hover, no compact/ghost-icon size) |
| C/desk/DockMobilePanelsDrawer.svelte:146 | `button[type=button]` | 5 | ListRow (missing); Desk refactor |
| C/desk/DockMobilePanelsDrawer.svelte:163 | `button[type=button]` | 5 | ListRow (missing); Desk refactor |
| C/desk/DockMobilePanelsDrawer.svelte:177 | `button[type=button]` | 5 | ListRow (missing); Desk refactor |
| C/desk/DockMobilePanelsDrawer.svelte:188 | `button[type=button]` | 5 | ListRow (missing); Desk refactor |
| C/desk/DockMobileTabs.svelte:39 | `button[type=button]` | 4 | Tabs; Desk refactor |
| C/desk/DockMobileView.svelte:62 | `button[type=button]` | 4 | Button; coordinate with Desk refactor |
| C/desk/DockResizeHandle.svelte:86 | `div role=slider` | 3 | div role=slider resize handle (pointer drag); coordinate with Desk refactor |
| C/desk/DockTabBar.svelte:197 | `button role=tab` | 3 | draggable dock tab (role=tab, DnD); coordinate with Desk refactor |
| C/desk/DockTabBar.svelte:222 | `span role=button` | 2 | span role=button: close affordance nested in a tab <button> (nested-interactive avoidance); coordinate with Desk refactor |
| C/desk/WorkspaceZone.svelte:104 | `button role=tab` | 3 | workspace tab (role=tab, DnD target); coordinate with Desk refactor |
| C/desk/WorkspaceZone.svelte:185 | `button` | 5 | IconButton (missing; nearest Button size="icon" is fixed 40px with lift-hover, no compact/ghost-icon size) |
| C/desk/WorkspaceZone.svelte:196 | `button` | 5 | ListRow (missing; popover menu item); Desk refactor |
| C/desk/WorkspaceZone.svelte:213 | `button` | 4 | Button size=sm; Desk refactor |
| C/desk/WorkspaceZone.svelte:227 | `input[type=text]` | 5 | InlineEditInput (missing); Desk refactor |
| C/desk/WorkspaceZone.svelte:235 | `button[type=submit]` | 4 | Button; Desk refactor |
| C/desk/WorkspaceZone.svelte:248 | `button` | 5 | IconButton (missing; nearest Button size="icon" is fixed 40px with lift-hover, no compact/ghost-icon size) |
| C/desk/WorkspaceZone.svelte:265 | `input[type=text]` | 5 | InlineEditInput (missing); Desk refactor |
| C/desk/WorkspaceZone.svelte:272 | `button[type=submit]` | 4 | Button; Desk refactor |
| C/desk/WorkspaceZone.svelte:279 | `button` | 5 | IconButton (missing; nearest Button size="icon" is fixed 40px with lift-hover, no compact/ghost-icon size) |
| C/desk/panels/bot/BotProviderSection.svelte:53 | `button[type=button]` | 2 | custom interactive region (provider row card) |
| C/desk/panels/bot/BotProviderSection.svelte:114 | `button[type=button]` | 5 | link-style text button (missing Button variant="link"); repeated text-link actions |
| C/desk/panels/bot/BotStorageSection.svelte:144 | `select` | 2 | documented: select binding a numeric value (pruneCount) |
| C/desk/panels/bot/BotStorageSection.svelte:183 | `button[type=button]` | 5 | IconButton (missing; nearest Button size="icon" is fixed 40px with lift-hover, no compact/ghost-icon size) |
| C/desk/panels/bot/BotStorageSection.svelte:199 | `button[type=button]` | 5 | link-style text button (missing Button variant="link"); repeated text-link actions |
| C/desk/panels/bot/ChatPanel.svelte:354 | `button[type=button]` | 4 | Button (variant/size exist) |
| C/desk/panels/editor/EditorPanel.svelte:495 | `button` | 5 | IconButton (missing; nearest Button size="icon" is fixed 40px with lift-hover, no compact/ghost-icon size) |
| C/desk/panels/editor/MarkdownSource.svelte:57 | `textarea` | 3 | markdown source editor textarea |
| C/desk/panels/editor/MetadataDrawer.svelte:108 | `button` | 4 | Button (variant/size exist) |
| C/desk/panels/editor/MetadataDrawer.svelte:117 | `textarea` | 4 | Textarea |
| C/desk/panels/editor/MetadataDrawer.svelte:152 | `button` | 4 | TagSelectable / Tag (tag chip) |
| C/desk/panels/editor/MetadataDrawer.svelte:173 | `button` | 4 | TagSelectable / Tag (tag chip) |
| C/desk/panels/explorer/ExplorerBreadcrumb.svelte:20 | `button[type=button]` | 5 | Breadcrumb (missing; 3 crumb buttons across Explorer + Treemap) |
| C/desk/panels/explorer/ExplorerPanel.svelte:440 | `input[type=file]` | 2 | sr-only file input behind a Button (file picker) |
| C/desk/panels/explorer/ExplorerPanel.svelte:448 | `input[type=file]` | 2 | sr-only file input behind a Button (folder picker) |
| C/desk/panels/explorer/ExplorerPanel.svelte:473 | `input[type=text]` | 4 | Input |
| C/desk/panels/explorer/ExplorerPanel.svelte:490 | `button` | 5 | IconButton (missing; nearest Button size="icon" is fixed 40px with lift-hover, no compact/ghost-icon size) |
| C/desk/panels/explorer/ExplorerPanel.svelte:506 | `button[type=button]` | 4 | TagSelectable (filter chip) |
| C/desk/panels/explorer/ExplorerPreview.svelte:96 | `button` | 5 | IconButton (missing; nearest Button size="icon" is fixed 40px with lift-hover, no compact/ghost-icon size) |
| C/desk/panels/explorer/MoveToDialog.svelte:135 | `input[type=text]` | 4 | Input |
| C/desk/panels/explorer/MoveToDialog.svelte:157 | `button[type=button] role=option` | 5 | ListRow / listbox option (missing; nearest Combobox/Command) |
| C/desk/panels/explorer/TreeNode.svelte:258 | `button` | 3 | file-tree row (drag/drop, roving focus) |
| C/desk/panels/explorer/TreeNode.svelte:269 | `input` | 5 | InlineEditInput (missing; 4 inline rename/create fields); coordinate with Desk refactor |
| C/desk/panels/explorer/TreeNode.svelte:305 | `button` | 3 | file-tree row (drag/drop, roving focus) |
| C/desk/panels/explorer/TreeNode.svelte:309 | `input` | 5 | InlineEditInput (missing) |
| C/desk/panels/explorer/TreeNode.svelte:334 | `button` | 5 | IconButton (missing; nearest Button size="icon" is fixed 40px with lift-hover, no compact/ghost-icon size) |
| C/desk/panels/explorer/TreeNode.svelte:384 | `button` | 4 | Button size=sm (delete confirm strip) |
| C/desk/panels/explorer/TreeNode.svelte:387 | `button` | 4 | Button size=sm |
| C/desk/panels/spreadsheet/SpreadsheetFormulaBar.svelte:31 | `input[type=text]` | 3 | spreadsheet formula bar (editor) |
| C/desk/panels/spreadsheet/SpreadsheetGrid.svelte:134 | `input[type=text]` | 3 | spreadsheet cell editor |
| C/primitives/button/Button.svelte:22 | `button` | 1 | Button primitive |
| C/primitives/carousel/Carousel.svelte:138 | `button[type=button]` | 2 | control inside Carousel primitive |
| C/primitives/carousel/Carousel.svelte:147 | `button[type=button]` | 2 | control inside Carousel primitive |
| C/primitives/carousel/Carousel.svelte:160 | `button[type=button] role=tab` | 2 | control inside Carousel primitive (dot tab) |
| C/primitives/carousel/Carousel.svelte:172 | `button[type=button]` | 2 | control inside Carousel primitive |
| C/primitives/checkbox/Checkbox.svelte:19 | `input[type=checkbox]` | 1 | Checkbox primitive (sr-only native input) |
| C/primitives/color-input/OklchColorInput.svelte:105 | `button[type=button]` | 1 | OklchColorInput primitive (swatch row toggle) |
| C/primitives/color-input/OklchColorInput.svelte:130 | `input[type=range]` | 1 | OklchColorInput primitive (L range) |
| C/primitives/color-input/OklchColorInput.svelte:148 | `input[type=range]` | 1 | OklchColorInput primitive (C range) |
| C/primitives/color-input/OklchColorInput.svelte:166 | `input[type=range]` | 1 | OklchColorInput primitive (H range) |
| C/primitives/color-input/OklchColorInput.svelte:183 | `input[type=text]` | 1 | OklchColorInput primitive (hex field) |
| C/primitives/combobox/Combobox.svelte:67 | `button[type=button]` | 2 | clear control inside Combobox primitive (tabindex=-1) |
| C/primitives/input/Input.svelte:16 | `input` | 1 | Input primitive |
| C/primitives/tag/Tag.svelte:56 | `button[type=button]` | 1 | Tag primitive (its own remove control) |
| C/primitives/tag/TagSelectable.svelte:26 | `button` | 1 | TagSelectable primitive |
| C/primitives/textarea/Textarea.svelte:14 | `textarea` | 1 | Textarea primitive |
| C/primitives/toggle-group/ToggleGroup.svelte:42 | `button` | 1 | ToggleGroup primitive |
| C/primitives/toggle/Toggle.svelte:19 | `button` | 1 | Toggle primitive |
| C/primitives/virtual-list/VirtualList.svelte:96 | `div role=option` | 1 | VirtualList primitive row (role=option) |
| C/shell/AnnouncementBanner.svelte:81 | `button` | 5 | IconButton (missing; nearest Button size="icon" is fixed 40px with lift-hover, no compact/ghost-icon size) |
| C/shell/ConsentBanner.svelte:68 | `button[type=button]` | 5 | link-style text button (missing Button variant="link"); repeated text-link actions |
| C/shell/DiceRollButton.svelte:28 | `button[type=button]` | 4 | Button size=icon (shell wrapper should wrap Button) |
| C/shell/Footer.svelte:26 | `button` | 5 | link-style text button (missing Button variant="link"); repeated text-link actions |
| C/shell/NavItem.svelte:105 | `button[type=button]` | 1 | NavItem shell component IS the nav-group disclosure |
| C/shell/PairingStrip.svelte:33 | `button[type=button]` | 5 | link-style text button (missing Button variant="link"); repeated text-link actions |
| C/shell/PairingStrip.svelte:36 | `button[type=button]` | 5 | link-style text button (missing Button variant="link"); repeated text-link actions |
| C/shell/ShortcutsDialog.svelte:69 | `button` | 5 | IconButton (missing; nearest Button size="icon" is fixed 40px with lift-hover, no compact/ghost-icon size) |
| C/shell/SidebarDrawer.svelte:118 | `button` | 5 | IconButton (missing; nearest Button size="icon" is fixed 40px with lift-hover, no compact/ghost-icon size) |
| C/shell/SidebarTriggers.svelte:42 | `button[type=button]` | 5 | IconButton (missing; nearest Button size="icon" is fixed 40px with lift-hover, no compact/ghost-icon size) |
| C/shell/SidebarTriggers.svelte:65 | `button[type=button]` | 5 | IconButton (missing; nearest Button size="icon" is fixed 40px with lift-hover, no compact/ghost-icon size) |
| C/shell/ThemeToggle.svelte:45 | `button[type=button]` | 5 | IconButton (missing; nearest Button size="icon" is fixed 40px with lift-hover, no compact/ghost-icon size) |
| C/shell/VelyMinimizedBubble.svelte:14 | `button[type=button]` | 5 | IconButton (missing; nearest Button size="icon" is fixed 40px with lift-hover, no compact/ghost-icon size) |
| C/shell/session/SessionWarningBanner.svelte:50 | `button[type=button]` | 4 | Button (variant/size exist) |
| C/shell/session/SessionWarningBanner.svelte:60 | `button[type=button]` | 4 | Button (variant/size exist) |
| C/shell/session/SessionWarningBanner.svelte:70 | `button[type=button]` | 5 | IconButton (missing; nearest Button size="icon" is fixed 40px with lift-hover, no compact/ghost-icon size) |
| C/showcases/cycle/CycleDetail.svelte:59 | `button` | 4 | Tabs (class="tab", no role=tab: a11y gap too) |
| C/showcases/cycle/CycleDetail.svelte:64 | `button` | 4 | Tabs |
| C/showcases/cycle/CycleDetail.svelte:69 | `button` | 4 | Tabs |
| C/showcases/cycle/CycleVizCard.svelte:31 | `button[type=button]` | 5 | IconButton (missing; nearest Button size="icon" is fixed 40px with lift-hover, no compact/ghost-icon size) |
| C/style/CascadePrompt.svelte:15 | `button[type=button]` | 4 | Button (variant/size exist) |
| C/style/StylePicker.svelte:67 | `button[type=button]` | 2 | documented: palette swatch card (rationale in file header) |
| C/style/StylePicker.svelte:99 | `button[type=button]` | 5 | link-style text button (missing Button variant="link"); repeated text-link actions |
| C/style/StylePicker.svelte:130 | `button[type=button]` | 2 | documented: palette swatch card |
| C/style/StylePicker.svelte:149 | `button[type=button]` | 2 | documented: palette swatch card |
| C/viz/chart/treemap/Treemap.svelte:151 | `button` | 5 | Breadcrumb (missing) |
| C/viz/chart/treemap/Treemap.svelte:159 | `button` | 5 | Breadcrumb (missing) |
| C/viz/graph/_shared/SvgGraphContainer.svelte:184 | `button` | 5 | IconButton (missing; nearest Button size="icon" is fixed 40px with lift-hover, no compact/ghost-icon size) |
| C/viz/graph/_shared/SvgGraphContainer.svelte:194 | `button` | 5 | IconButton (missing; nearest Button size="icon" is fixed 40px with lift-hover, no compact/ghost-icon size) |
| C/viz/graph/_shared/SvgGraphContainer.svelte:204 | `button` | 5 | IconButton (missing; nearest Button size="icon" is fixed 40px with lift-hover, no compact/ghost-icon size) |
| C/viz/graph/dag/DagGraph.svelte:283 | `g role=button` | 3 | SVG <g role=button> graph node |
| C/viz/graph/knowledge/KnowledgeFilters.svelte:98 | `input[type=text]` | 4 | Input |
| C/viz/graph/knowledge/KnowledgeFilters.svelte:114 | `input[type=checkbox]` | 4 | Checkbox |
| C/viz/graph/knowledge/KnowledgeFilters.svelte:131 | `input[type=checkbox]` | 4 | Checkbox |
| C/viz/graph/knowledge/KnowledgeFilters.svelte:143 | `button[type=button]` | 4 | Button (variant/size exist) |
| C/viz/graph/knowledge/KnowledgeGraph.svelte:98 | `button[type=button]` | 4 | Button (variant/size exist) |
| C/viz/graph/network/NetworkGraph.svelte:410 | `g role=button` | 3 | SVG <g role=button> graph node |
| C/viz/graph/sankey/SankeyDiagram.svelte:255 | `g role=button` | 3 | SVG <g role=button> sankey node |
| C/viz/graph/tree/TreeGraph.svelte:216 | `g role=button` | 3 | SVG <g role=button> tree node |
| C/viz/timeline/Waterfall.svelte:114 | `button[type=button]` | 3 | timeline bar as button (geometry-positioned) |
| src/routes/(dev)/keyboard-diagnostics/+page.svelte:268 | `input[type=text]` | 2 | dev diagnostic deliberately raw (measures native key events) |
| src/routes/(dev)/keyboard-diagnostics/+page.svelte:273 | `input[type=text]` | 2 | dev diagnostic deliberately raw |
| src/routes/(dev)/keyboard-diagnostics/+page.svelte:283 | `textarea` | 2 | dev diagnostic deliberately raw |
| R/(public)/+page.svelte:166 | `button` | 5 | SplitButton (missing; home hero + menus showcase) |
| R/(public)/+page.svelte:176 | `button` | 5 | SplitButton (missing) |
| R/(public)/+page.svelte:186 | `button` | 2 | DropdownMenu trigger child ({...props} from headless snippet) |
| R/(public)/feedback/+page.svelte:191 | `input[type=text]` | 2 | honeypot bot-trap field (must stay unstyled native) |
| R/(public)/showcases/3d/animated-scene/+page.svelte:28 | `button` | 4 | ToggleGroup (animation choice) |
| R/(public)/showcases/3d/compose/_components/ComposeView.svelte:377 | `input[type=file]` | 2 | sr-only file input behind a Button |
| R/(public)/showcases/abuse/captcha/+page.svelte:120 | `button[type=button]` | 4 | Button (variant/size exist) |
| R/(public)/showcases/ai/_components/TurnTree.svelte:220 | `button[type=button]` | 5 | disclosure caret (IconButton missing) |
| R/(public)/showcases/ai/_components/turn-graph/TurnGraphFlowNode.svelte:39 | `button[type=button]` | 3 | control inside @xyflow node (nodrag nopan) |
| R/(public)/showcases/ai/_components/turn-graph/TurnGraphGroupNode.svelte:41 | `button[type=button]` | 3 | control inside @xyflow node (nodrag nopan) |
| R/(public)/showcases/ai/_components/turn-graph/TurnGraphList.svelte:83 | `button[type=button]` | 2 | custom interactive region (turn card) |
| R/(public)/showcases/ai/_components/turn-graph/TurnGraphList.svelte:98 | `button[type=button]` | 5 | IconButton (missing; nearest Button size="icon" is fixed 40px with lift-hover, no compact/ghost-icon size) |
| R/(public)/showcases/analytics/_components/DateRangePresets.svelte:32 | `button role=radio` | 5 | RadioGroup / segmented (missing; nearest ToggleGroup type=single) - 4 radio-semantic sites |
| R/(public)/showcases/db/graph/traversal/+page.svelte:302 | `textarea` | 3 | Cypher REPL code textarea |
| R/(public)/showcases/db/storage/transfer/+page.svelte:171 | `input[type=file]` | 5 | FileInput/FilePicker (missing) |
| R/(public)/showcases/db/storage/transfer/+page.svelte:321 | `input[type=number]` | 4 | Input type=number |
| R/(public)/showcases/db/storage/transfer/+page.svelte:333 | `input[type=number]` | 4 | Input type=number |
| R/(public)/showcases/external-service/+page.svelte:178 | `input[type=text]` | 2 | honeypot bot-trap field |
| R/(public)/showcases/forms/advanced/reset/+page.svelte:47 | `input[type=range]` | 4 | Slider |
| R/(public)/showcases/forms/auth/_sections/CipherSection.svelte:141 | `input[type=text]` | 3 | per-digit OTP cipher boxes (custom keyboard flow) |
| R/(public)/showcases/mcp/_components/VizDemoCard.svelte:55 | `button role=tab` | 4 | Tabs (and the file duplicates showcases/viz/_components/VizDemoCard.svelte) |
| R/(public)/showcases/mcp/_components/VizDemoCard.svelte:69 | `button role=tab` | 4 | Tabs |
| R/(public)/showcases/mcp/_components/VizDemoCard.svelte:84 | `button role=tab` | 4 | Tabs |
| R/(public)/showcases/name-check/+page.svelte:141 | `input[type=text]` | 2 | honeypot bot-trap field |
| R/(public)/showcases/notifications/send/+page.svelte:75 | `button[type=submit]` | 2 | custom interactive region (quick-send card, submit) |
| R/(public)/showcases/toolkits/image-kit/+page.svelte:309 | `input[type=file]` | 5 | FileInput/FilePicker (missing) |
| R/(public)/showcases/toolkits/image-kit/_components/CropStudio.svelte:328 | `button[type=button]` | 3 | crop frame drag surface |
| R/(public)/showcases/toolkits/image-metadata/+page.svelte:378 | `input[type=file]` | 5 | FileInput/FilePicker (missing) |
| R/(public)/showcases/toolkits/image-metadata/+page.svelte:640 | `input[type=checkbox]` | 2 | aria-hidden sr-only form mirror for superforms field |
| R/(public)/showcases/toolkits/image-metadata/+page.svelte:704 | `button[type=button]` | 4 | TagSelectable (conflict chip) |
| R/(public)/showcases/ui/+layout.svelte:36 | `button` | 5 | IconButton (missing; nearest Button size="icon" is fixed 40px with lift-hover, no compact/ghost-icon size) |
| R/(public)/showcases/ui/menus/_sections/OverflowSection.svelte:35 | `button` | 2 | DropdownMenu trigger child ({...props}) |
| R/(public)/showcases/ui/menus/_sections/OverflowSection.svelte:52 | `button` | 5 | SplitButton (missing) |
| R/(public)/showcases/ui/menus/_sections/OverflowSection.svelte:64 | `button` | 2 | DropdownMenu trigger child ({...props}) of split button |
| R/(public)/showcases/ui/menus/_sections/OverflowSection.svelte:92 | `button` | 2 | DropdownMenu trigger child ({...props}) |
| R/(public)/showcases/ui/menus/_sections/SelectionBarSection.svelte:96 | `input[type=checkbox]` | 2 | documented: checkbox in selectable rows |
| R/(public)/showcases/ui/menus/_sections/SelectionBarSection.svelte:109 | `input[type=checkbox]` | 2 | documented: checkbox in selectable rows |
| R/(public)/showcases/ui/tables/_sections/CartographSection.svelte:160 | `input[type=checkbox]` | 2 | documented: checkbox in table rows (indeterminate) |
| R/(public)/showcases/ui/tables/_sections/CartographSection.svelte:172 | `button` | 2 | documented: sort header (3 copies -> SortHeader candidate) |
| R/(public)/showcases/ui/tables/_sections/CartographSection.svelte:196 | `input[type=checkbox]` | 2 | documented: checkbox in table rows |
| R/(public)/showcases/ui/tables/_sections/CartographSection.svelte:241 | `select` | 2 | documented: select binding a numeric value (pageSize) |
| R/(public)/showcases/ui/tables/_sections/FolioSection.svelte:76 | `button` | 2 | documented: custom interactive region (group header row) |
| R/(public)/showcases/ui/tables/_sections/LedgerSection.svelte:67 | `button` | 2 | documented: sort header |
| R/(public)/showcases/ui/tables/_sections/ObservatorySection.svelte:77 | `button` | 2 | documented: sort header |
| R/(public)/showcases/ui/tables/_sections/ObservatorySection.svelte:130 | `select` | 2 | documented: select binding a numeric value (pageSize) |
| R/(public)/showcases/ui/tables/_sections/SpecimenSection.svelte:73 | `input[type=checkbox]` | 2 | documented: checkbox in table rows (indeterminate) |
| R/(public)/showcases/ui/tables/_sections/SpecimenSection.svelte:94 | `input[type=checkbox]` | 2 | documented: checkbox in table rows |
| R/(public)/showcases/ui/typography/+page.svelte:163 | `button role=tab` | 4 | Tabs or ToggleGroup |
| R/(public)/showcases/ui/typography/+page.svelte:172 | `button role=tab` | 4 | Tabs or ToggleGroup |
| R/(public)/showcases/ui/typography/_components/FontPicker.svelte:54 | `button` | 4 | ToggleGroup (mode switch) |
| R/(public)/showcases/ui/typography/_components/FontPicker.svelte:61 | `button` | 4 | ToggleGroup (mode switch) |
| R/(public)/showcases/ui/typography/_components/FontPicker.svelte:73 | `button role=tab` | 4 | Tabs |
| R/(public)/showcases/ui/typography/_components/FontPicker.svelte:90 | `button` | 2 | custom interactive region (font specimen option) |
| R/(public)/showcases/ui/typography/_components/FontPicker.svelte:129 | `button` | 2 | custom interactive region (font specimen option) |
| R/(public)/showcases/ui/typography/_components/FontPicker.svelte:142 | `button` | 4 | Button (variant/size exist) |
| R/(public)/showcases/ui/typography/_components/FontPicker.svelte:162 | `button` | 2 | custom interactive region (font specimen option) |
| R/(public)/showcases/ui/typography/_components/FontPicker.svelte:181 | `button` | 2 | custom interactive region (preset card) |
| R/(public)/showcases/ui/typography/_components/FontPreview.svelte:90 | `input[type=text]` | 4 | Input |
| R/(public)/showcases/ui/typography/_components/FontPreview.svelte:97 | `button` | 4 | Button (variant/size exist) |
| R/(public)/showcases/viz/_components/VizDemoCard.svelte:50 | `button role=tab` | 4 | Tabs |
| R/(public)/showcases/viz/_components/VizDemoCard.svelte:64 | `button role=tab` | 4 | Tabs |
| R/(public)/showcases/viz/_components/VizDemoCard.svelte:79 | `button role=tab` | 4 | Tabs |
| R/(public)/showcases/workers/_components/ThreadDemo.svelte:217 | `input[type=file]` | 5 | FileInput/FilePicker (missing) |
| R/(public)/studio/architecture/_components/DraftsPanel.svelte:53 | `input[type=file]` | 2 | sr-only file input behind a Button |
| R/account/notifications/settings/+page.svelte:260 | `input[type=radio]` | 5 | RadioGroup (missing) |
| R/account/settings/+page.svelte:231 | `input[type=file]` | 2 | hidden file input behind avatar Button |
| R/admin/+layout.svelte:38 | `button[type=button]` | 5 | IconButton (missing; nearest Button size="icon" is fixed 40px with lift-hover, no compact/ghost-icon size) |
| R/admin/audit/+page.svelte:72 | `select` | 4 | Select (needs a `name` prop for native GET forms - extend Select) |
| R/admin/audit/+page.svelte:85 | `input[type=date]` | 5 | DateInput (missing; Calendar exists but no field wrapper) - 4 sites |
| R/admin/audit/+page.svelte:89 | `input[type=date]` | 5 | DateInput (missing) |
| R/admin/audit/+page.svelte:146 | `button` | 5 | link-style text button (missing Button variant="link"); repeated text-link actions |
| R/admin/content/comments/+page.svelte:31 | `select` | 4 | Select (needs `name`) |
| R/admin/content/tags/+page.svelte:418 | `button[type=button]` | 5 | IconButton (missing; nearest Button size="icon" is fixed 40px with lift-hover, no compact/ghost-icon size) |
| R/admin/content/tags/+page.svelte:429 | `button[type=button]` | 5 | IconButton (missing; nearest Button size="icon" is fixed 40px with lift-hover, no compact/ghost-icon size) |
| R/admin/content/tags/+page.svelte:448 | `button[type=button]` | 5 | SwatchPicker (missing; tags page x4 + MaterialPicker) |
| R/admin/content/tags/+page.svelte:459 | `button[type=button]` | 5 | SwatchPicker (missing) |
| R/admin/content/tags/+page.svelte:569 | `button[type=button]` | 5 | IconButton (missing; nearest Button size="icon" is fixed 40px with lift-hover, no compact/ghost-icon size) |
| R/admin/content/tags/+page.svelte:580 | `button[type=button]` | 5 | IconButton (missing; nearest Button size="icon" is fixed 40px with lift-hover, no compact/ghost-icon size) |
| R/admin/content/tags/+page.svelte:599 | `button[type=button]` | 5 | SwatchPicker (missing) |
| R/admin/content/tags/+page.svelte:610 | `button[type=button]` | 5 | SwatchPicker (missing) |
| R/admin/notifications/+page.svelte:227 | `select` | 4 | Select (needs `name`) |
| R/admin/notifications/+page.svelte:233 | `select` | 4 | Select (needs `name`) |
| R/admin/notifications/+page.svelte:421 | `input[type=radio]` | 5 | RadioGroup (missing) |
| R/admin/notifications/+page.svelte:435 | `input[type=datetime-local]` | 5 | DateTimeInput (missing) |
| R/admin/notifications/+page.svelte:439 | `input[type=datetime-local]` | 5 | DateTimeInput (missing) |
| R/auth/verify/+page.svelte:113 | `input[type=text]` | 4 | Input (OTP code) |
| R/auth/verify/+page.svelte:141 | `button` | 5 | link-style text button (missing Button variant="link"); repeated text-link actions |
