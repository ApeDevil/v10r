# Stage 8D inventories — native controls and colours

Measured on the Stage 8D working tree (2026-11-30), with the same rules the gates enforce, so the
tables below and the gates cannot disagree. The authority for each occurrence is the exception file
the gate reads; this page is a snapshot of it. Report: [stage-8d.md](../stage-8d.md). The Slice 8
baseline: [slice-8-inventory/controls.md](../slice-8-inventory/controls.md),
[colors.md](../slice-8-inventory/colors.md).

## Native controls

**Method.** `scripts/frontend/control-inventory.ts` parses every `.svelte` file under `src/` with
the Svelte compiler (the scanner behind `component-first.gate.test.ts`) and reports each
`<button>`, `<input>`, `<select>`, `<textarea>` and element with a widget role or `contenteditable`,
with a stable id `file::signature::hash` (an ordinal suffix separates identical twins). Three
allowances are applied by rule, not by list: `input[type=hidden]`, controls inside
`src/lib/components/primitives/` (the components themselves) and the `{...props}` child of a
headless trigger. Everything else needs an entry in `src/lib/component-first.exceptions.ts` with a
disposition and a reason, and the gate fails on a missing or stale entry.

| Class | Slice 8 | 8D |
|---|---|---|
| Total occurrences | 428 | 292 |
| Hidden inputs (rule) | 175 | 174 |
| Inside a primitive (rule) | 17 | 22 |
| Headless trigger child (rule) | 9 | 8 |
| Specialized interaction or visualization | 22 | 19 |
| Justified low-level | 50 | 13 |
| Desk, waits for D-14 | 59 | 56 |
| Debt: an existing component should be reused | 65 | **0** |
| Debt: a reusable component was missing | 99 | **0** |

The Slice 8 "justified" class mixed rule allowances with listed ones; 8D moves the rule cases to the
three allowances and lists only the 13 that need a reason. The 164 debt occurrences were converted
to components (`IconButton` replaced 46 alone), or, where a control is a real specialized surface,
listed with its reason.

### Listed occurrences (88)

| Id | Disposition | Why |
|---|---|---|
| `src/lib/components/desk/DeskPreferencesDialog.svelte::input::55320401` | desk | Desk refactor (D-14): ApeDevil plans to refactor the Desk altogether; its controls move with it, owner ApeDevil. |
| `src/lib/components/desk/DockActivityBar.svelte::button::198668ec` | desk | Desk refactor (D-14): ApeDevil plans to refactor the Desk altogether; its controls move with it, owner ApeDevil. |
| `src/lib/components/desk/DockActivityBar.svelte::button::9aa24726` | desk | Desk refactor (D-14): ApeDevil plans to refactor the Desk altogether; its controls move with it, owner ApeDevil. |
| `src/lib/components/desk/DockMobileBar.svelte::button::1fa61419` | desk | Desk refactor (D-14): ApeDevil plans to refactor the Desk altogether; its controls move with it, owner ApeDevil. |
| `src/lib/components/desk/DockMobileCommandsDrawer.svelte::button::90fc61c0` | desk | Desk refactor (D-14): ApeDevil plans to refactor the Desk altogether; its controls move with it, owner ApeDevil. |
| `src/lib/components/desk/DockMobileControls.svelte::button::8f07d4a4` | desk | Desk refactor (D-14): ApeDevil plans to refactor the Desk altogether; its controls move with it, owner ApeDevil. |
| `src/lib/components/desk/DockMobileControls.svelte::button::ce6ef416` | desk | Desk refactor (D-14): ApeDevil plans to refactor the Desk altogether; its controls move with it, owner ApeDevil. |
| `src/lib/components/desk/DockMobilePanelsDrawer.svelte::button::183d764a` | desk | Desk refactor (D-14): ApeDevil plans to refactor the Desk altogether; its controls move with it, owner ApeDevil. |
| `src/lib/components/desk/DockMobilePanelsDrawer.svelte::button::60f6d7e1` | desk | Desk refactor (D-14): ApeDevil plans to refactor the Desk altogether; its controls move with it, owner ApeDevil. |
| `src/lib/components/desk/DockMobilePanelsDrawer.svelte::button::693b0b2e` | desk | Desk refactor (D-14): ApeDevil plans to refactor the Desk altogether; its controls move with it, owner ApeDevil. |
| `src/lib/components/desk/DockMobilePanelsDrawer.svelte::button::7848731d` | desk | Desk refactor (D-14): ApeDevil plans to refactor the Desk altogether; its controls move with it, owner ApeDevil. |
| `src/lib/components/desk/DockMobilePanelsDrawer.svelte::button::8021086c` | desk | Desk refactor (D-14): ApeDevil plans to refactor the Desk altogether; its controls move with it, owner ApeDevil. |
| `src/lib/components/desk/DockMobilePanelsDrawer.svelte::button::d62cff9b` | desk | Desk refactor (D-14): ApeDevil plans to refactor the Desk altogether; its controls move with it, owner ApeDevil. |
| `src/lib/components/desk/DockMobilePanelsDrawer.svelte::button::fc073120` | desk | Desk refactor (D-14): ApeDevil plans to refactor the Desk altogether; its controls move with it, owner ApeDevil. |
| `src/lib/components/desk/DockMobileTabs.svelte::button::24f0dec0` | desk | Desk refactor (D-14): ApeDevil plans to refactor the Desk altogether; its controls move with it, owner ApeDevil. |
| `src/lib/components/desk/DockMobileView.svelte::button::dda647a1` | desk | Desk refactor (D-14): ApeDevil plans to refactor the Desk altogether; its controls move with it, owner ApeDevil. |
| `src/lib/components/desk/DockResizeHandle.svelte::div[role=slider]::25097a71` | desk | Desk refactor (D-14): ApeDevil plans to refactor the Desk altogether; its controls move with it, owner ApeDevil. |
| `src/lib/components/desk/DockTabBar.svelte::span[role=button]::fa40d04e` | desk | Desk refactor (D-14): ApeDevil plans to refactor the Desk altogether; its controls move with it, owner ApeDevil. |
| `src/lib/components/desk/panels/bot/BotProviderSection.svelte::button::57b63816` | desk | Desk refactor (D-14): ApeDevil plans to refactor the Desk altogether; its controls move with it, owner ApeDevil. |
| `src/lib/components/desk/panels/bot/BotProviderSection.svelte::button::c020f123` | desk | Desk refactor (D-14): ApeDevil plans to refactor the Desk altogether; its controls move with it, owner ApeDevil. |
| `src/lib/components/desk/panels/bot/BotStorageSection.svelte::button::68e87395` | desk | Desk refactor (D-14): ApeDevil plans to refactor the Desk altogether; its controls move with it, owner ApeDevil. |
| `src/lib/components/desk/panels/bot/BotStorageSection.svelte::button::a7b11a95` | desk | Desk refactor (D-14): ApeDevil plans to refactor the Desk altogether; its controls move with it, owner ApeDevil. |
| `src/lib/components/desk/panels/bot/BotStorageSection.svelte::select::656a47aa` | desk | Desk refactor (D-14): ApeDevil plans to refactor the Desk altogether; its controls move with it, owner ApeDevil. |
| `src/lib/components/desk/panels/bot/ChatPanel.svelte::button::e47a7b62` | desk | Desk refactor (D-14): ApeDevil plans to refactor the Desk altogether; its controls move with it, owner ApeDevil. |
| `src/lib/components/desk/panels/editor/EditorPanel.svelte::button::ce008a22` | desk | Desk refactor (D-14): ApeDevil plans to refactor the Desk altogether; its controls move with it, owner ApeDevil. |
| `src/lib/components/desk/panels/editor/MarkdownSource.svelte::textarea::1cc6072a` | desk | Desk refactor (D-14): ApeDevil plans to refactor the Desk altogether; its controls move with it, owner ApeDevil. |
| `src/lib/components/desk/panels/editor/MetadataDrawer.svelte::button::0e20e0b2` | desk | Desk refactor (D-14): ApeDevil plans to refactor the Desk altogether; its controls move with it, owner ApeDevil. |
| `src/lib/components/desk/panels/editor/MetadataDrawer.svelte::button::14ad5f6a` | desk | Desk refactor (D-14): ApeDevil plans to refactor the Desk altogether; its controls move with it, owner ApeDevil. |
| `src/lib/components/desk/panels/editor/MetadataDrawer.svelte::button::60180fcf` | desk | Desk refactor (D-14): ApeDevil plans to refactor the Desk altogether; its controls move with it, owner ApeDevil. |
| `src/lib/components/desk/panels/editor/MetadataDrawer.svelte::textarea::d8e18903` | desk | Desk refactor (D-14): ApeDevil plans to refactor the Desk altogether; its controls move with it, owner ApeDevil. |
| `src/lib/components/desk/panels/explorer/ExplorerBreadcrumb.svelte::button::e10759f4` | desk | Desk refactor (D-14): ApeDevil plans to refactor the Desk altogether; its controls move with it, owner ApeDevil. |
| `src/lib/components/desk/panels/explorer/ExplorerPanel.svelte::button::007f6516` | desk | Desk refactor (D-14): ApeDevil plans to refactor the Desk altogether; its controls move with it, owner ApeDevil. |
| `src/lib/components/desk/panels/explorer/ExplorerPanel.svelte::button::27aa213c` | desk | Desk refactor (D-14): ApeDevil plans to refactor the Desk altogether; its controls move with it, owner ApeDevil. |
| `src/lib/components/desk/panels/explorer/ExplorerPanel.svelte::input[type=file]::aed25a1b` | desk | Desk refactor (D-14): ApeDevil plans to refactor the Desk altogether; its controls move with it, owner ApeDevil. |
| `src/lib/components/desk/panels/explorer/ExplorerPanel.svelte::input[type=file]::f5d95c5e` | desk | Desk refactor (D-14): ApeDevil plans to refactor the Desk altogether; its controls move with it, owner ApeDevil. |
| `src/lib/components/desk/panels/explorer/ExplorerPanel.svelte::input[type=text]::22ecba43` | desk | Desk refactor (D-14): ApeDevil plans to refactor the Desk altogether; its controls move with it, owner ApeDevil. |
| `src/lib/components/desk/panels/explorer/ExplorerPreview.svelte::button::c8591878` | desk | Desk refactor (D-14): ApeDevil plans to refactor the Desk altogether; its controls move with it, owner ApeDevil. |
| `src/lib/components/desk/panels/explorer/MoveToDialog.svelte::button[role=option]::38e95e3e` | desk | Desk refactor (D-14): ApeDevil plans to refactor the Desk altogether; its controls move with it, owner ApeDevil. |
| `src/lib/components/desk/panels/explorer/MoveToDialog.svelte::input[type=text]::db7ba6bc` | desk | Desk refactor (D-14): ApeDevil plans to refactor the Desk altogether; its controls move with it, owner ApeDevil. |
| `src/lib/components/desk/panels/explorer/TreeNode.svelte::button::36138363` | desk | Desk refactor (D-14): ApeDevil plans to refactor the Desk altogether; its controls move with it, owner ApeDevil. |
| `src/lib/components/desk/panels/explorer/TreeNode.svelte::button::3eb05f42` | desk | Desk refactor (D-14): ApeDevil plans to refactor the Desk altogether; its controls move with it, owner ApeDevil. |
| `src/lib/components/desk/panels/explorer/TreeNode.svelte::button::a9f49cd2` | desk | Desk refactor (D-14): ApeDevil plans to refactor the Desk altogether; its controls move with it, owner ApeDevil. |
| `src/lib/components/desk/panels/explorer/TreeNode.svelte::button::e99a25a8` | desk | Desk refactor (D-14): ApeDevil plans to refactor the Desk altogether; its controls move with it, owner ApeDevil. |
| `src/lib/components/desk/panels/explorer/TreeNode.svelte::button::f435f31b` | desk | Desk refactor (D-14): ApeDevil plans to refactor the Desk altogether; its controls move with it, owner ApeDevil. |
| `src/lib/components/desk/panels/explorer/TreeNode.svelte::input::cde54170` | desk | Desk refactor (D-14): ApeDevil plans to refactor the Desk altogether; its controls move with it, owner ApeDevil. |
| `src/lib/components/desk/panels/explorer/TreeNode.svelte::input::cde54170#2` | desk | Desk refactor (D-14): ApeDevil plans to refactor the Desk altogether; its controls move with it, owner ApeDevil. |
| `src/lib/components/desk/panels/spreadsheet/SpreadsheetFormulaBar.svelte::input[type=text]::2131b5fe` | desk | Desk refactor (D-14): ApeDevil plans to refactor the Desk altogether; its controls move with it, owner ApeDevil. |
| `src/lib/components/desk/panels/spreadsheet/SpreadsheetGrid.svelte::input[type=text]::c5129bd6` | desk | Desk refactor (D-14): ApeDevil plans to refactor the Desk altogether; its controls move with it, owner ApeDevil. |
| `src/lib/components/desk/WorkspaceZone.svelte::button::07e76a26` | desk | Desk refactor (D-14): ApeDevil plans to refactor the Desk altogether; its controls move with it, owner ApeDevil. |
| `src/lib/components/desk/WorkspaceZone.svelte::button::09950f42` | desk | Desk refactor (D-14): ApeDevil plans to refactor the Desk altogether; its controls move with it, owner ApeDevil. |
| `src/lib/components/desk/WorkspaceZone.svelte::button::1169fba4` | desk | Desk refactor (D-14): ApeDevil plans to refactor the Desk altogether; its controls move with it, owner ApeDevil. |
| `src/lib/components/desk/WorkspaceZone.svelte::button::28a3f762` | desk | Desk refactor (D-14): ApeDevil plans to refactor the Desk altogether; its controls move with it, owner ApeDevil. |
| `src/lib/components/desk/WorkspaceZone.svelte::button::d0c1976b` | desk | Desk refactor (D-14): ApeDevil plans to refactor the Desk altogether; its controls move with it, owner ApeDevil. |
| `src/lib/components/desk/WorkspaceZone.svelte::button[role=tab]::1b8e0207` | desk | Desk refactor (D-14): ApeDevil plans to refactor the Desk altogether; its controls move with it, owner ApeDevil. |
| `src/lib/components/desk/WorkspaceZone.svelte::input[type=text]::8e084bf8` | desk | Desk refactor (D-14): ApeDevil plans to refactor the Desk altogether; its controls move with it, owner ApeDevil. |
| `src/lib/components/desk/WorkspaceZone.svelte::input[type=text]::ab8721b5` | desk | Desk refactor (D-14): ApeDevil plans to refactor the Desk altogether; its controls move with it, owner ApeDevil. |
| `src/lib/components/3d/ViewerOverlay.svelte::button::2243fb83` | justified | Chips over the 3D canvas: TagSelectable semantics fit, but its surface look does not sit on the frosted media overlay. Follow-up: a TagSelectable overlay variant. |
| `src/lib/components/3d/ViewerOverlay.svelte::button::23d048cf` | justified | Chips over the 3D canvas: TagSelectable semantics fit, but its surface look does not sit on the frosted media overlay. Follow-up: a TagSelectable overlay variant. |
| `src/routes/(dev)/keyboard-diagnostics/+page.svelte::input[type=text]::25be5cee` | justified | Developer diagnostic that compares native fields with the Input primitive on purpose. |
| `src/routes/(dev)/keyboard-diagnostics/+page.svelte::input[type=text]::6467cc27` | justified | Developer diagnostic that compares native fields with the Input primitive on purpose. |
| `src/routes/(dev)/keyboard-diagnostics/+page.svelte::textarea::51e700b3` | justified | Developer diagnostic that compares native fields with the Input primitive on purpose. |
| `src/routes/[[locale=locale]]/(public)/feedback/+page.svelte::input[type=text]::7af6c60e` | justified | Honeypot field: it must be a plain native input that people never see and bots fill. |
| `src/routes/[[locale=locale]]/(public)/showcases/db/storage/transfer/+page.svelte::input[type=file]::318895b6` | justified | Drop zone: the native file input covers the zone so a drop lands on it; FileInput is a button, not a drop target. |
| `src/routes/[[locale=locale]]/(public)/showcases/external-service/+page.svelte::input[type=text]::07aa9b10` | justified | Honeypot field: it must be a plain native input that people never see and bots fill. |
| `src/routes/[[locale=locale]]/(public)/showcases/name-check/+page.svelte::input[type=text]::f83849e2` | justified | Honeypot field: it must be a plain native input that people never see and bots fill. |
| `src/routes/[[locale=locale]]/(public)/showcases/toolkits/image-metadata/+page.svelte::input[type=checkbox]::f69b8c57` | justified | Hidden form carrier (`sr-only`, `aria-hidden`) bound to the Superform; the visible control is elsewhere. |
| `src/routes/[[locale=locale]]/(public)/showcases/ui/typography/_components/FontPicker.svelte::button[role=tab]::2351fbbf` | justified | Category tabs that filter one list (no separate panels); bits-ui Tabs needs a panel per tab. |
| `src/routes/[[locale=locale]]/(public)/showcases/workers/_components/ThreadDemo.svelte::input[type=file]::a5208bca` | justified | Drop zone: the native file input covers the zone so a drop lands on it; FileInput is a button, not a drop target. |
| `src/routes/[[locale=locale]]/admin/notifications/+page.svelte::input[type=radio]::c8d3875f` | justified | Native radio inside a segmented label set, posted by the compose form; RadioGroup would replace the segmented look the admin form uses for severity. |
| `src/lib/components/3d/PartPhotoGallery.svelte::button::c453ccf7` | specialized | Image thumbnail that opens the lightbox; the content is the photo. |
| `src/lib/components/3d/SceneCard.svelte::button::bc6a5708` | specialized | Media card: the whole preview card opens the 3D viewer and owns its focus return. |
| `src/lib/components/blog/embeds/SceneEmbed.svelte::button::cf36dc27` | specialized | Click-to-activate overlay covering a 3D embed so scrolling past it never captures the wheel; it is a surface, not a button look. |
| `src/lib/components/composites/gallery-card/GalleryCard.svelte::button::58052774` | specialized | Image thumbnail strip with a roving tabindex and arrow keys owned by the gallery; the content is the image itself. |
| `src/lib/components/composites/nav-section/NavSection.svelte::button::b27e74e0` | specialized | Scroll-spy section chip: `aria-current`, `data-section` and focus-scroll are its contract; TagSelectable is an `aria-pressed` toggle, the wrong semantics for navigation. |
| `src/lib/components/composites/nav-tab/NavTab.svelte::a[role=tab]::6abfdf1c` | specialized | The canonical section-tab link (F-3): navigation rendered as tabs must stay an `<a href>`, which bits-ui Tabs (panel switching) is not. |
| `src/lib/components/composites/reorderable-panes/PaneTabBar.svelte::button::e3749b82` | specialized | Drag handle: pointer capture plus keyboard reordering is the control; no primitive is a drag handle. |
| `src/lib/components/composites/split-button/SplitButton.svelte::button::53f74226` | specialized | SplitButton defines the split control: its main half is the button the composite exists to join to a menu. |
| `src/lib/components/composites/tag-input/TagInput.svelte::input[type=text]::953ee0f2` | specialized | The token-entry field inside the tag composite: chips and caret share one bordered field, so Input's own field chrome would nest a field in a field. |
| `src/lib/components/shell/SidebarAction.svelte::button::d77a858c` | specialized | SidebarAction defines the sidebar's dual-mode action button (rail icon, expanded row); Search, Vely, Theme and Shuffle render through it. |
| `src/lib/components/viz/graph/dag/DagGraph.svelte::g[role=button]::1bd17446` | specialized | SVG node: HTML components cannot live inside SVG; the node is a focusable `<g role="button">` with its own keyboard handling. |
| `src/lib/components/viz/graph/network/NetworkGraph.svelte::g[role=button]::df558481` | specialized | SVG node: HTML components cannot live inside SVG; the node is a focusable `<g role="button">` with its own keyboard handling. |
| `src/lib/components/viz/graph/sankey/SankeyDiagram.svelte::g[role=button]::5ef45439` | specialized | SVG node: HTML components cannot live inside SVG; the node is a focusable `<g role="button">` with its own keyboard handling. |
| `src/lib/components/viz/graph/tree/TreeGraph.svelte::g[role=button]::85ca149b` | specialized | SVG node: HTML components cannot live inside SVG; the node is a focusable `<g role="button">` with its own keyboard handling. |
| `src/lib/components/viz/timeline/Waterfall.svelte::button::2de5054d` | specialized | Timeline bar positioned and sized by its timing; activating it selects the span. |
| `src/routes/[[locale=locale]]/(public)/showcases/forms/auth/_sections/CipherSection.svelte::input[type=text]::7f7710db` | specialized | One-character code cell of the OTP showcase: focus moves cell to cell, which the showcase demonstrates. |
| `src/routes/[[locale=locale]]/(public)/showcases/notifications/send/+page.svelte::button::71d6c8c4` | specialized | Quick-send card: each card is its form's submit button with icon, title and description. |
| `src/routes/[[locale=locale]]/(public)/showcases/toolkits/image-kit/_components/CropStudio.svelte::button::c4f2810a` | specialized | Draggable crop frame: pointer and arrow-key move/resize on the image are the control. |
| `src/routes/[[locale=locale]]/(public)/showcases/ui/tables/_sections/FolioSection.svelte::button::b4e177a0` | specialized | Group header row of the grouped table: a disclosure spanning the row, demonstrated by the showcase itself. |

## Colours

**Method.** `color-token.gate.test.ts` scans every `.svelte`, `.ts`, `.css` and `.js` file under
`src/` (except `src/app.css`, the token source, and generated Paraglide output) for hex, `rgb()`,
`hsl()`, `oklch()`, named colours in colour properties and UnoCSS default-palette utilities. A
literal passes only from a data source listed by path or as an occurrence listed by id in
`src/lib/color-token.exceptions.ts`, each with a kind and a reason.

| Measure | Slice 8 | 8D |
|---|---|---|
| Presentation colours that should be tokens | ≈118 | **0** outside the Desk |
| Literal occurrences accepted | — | 18 |
| Data sources accepted by path | — | 8 |

### Accepted occurrences (18)

| Id | Kind | Reason |
|---|---|---|
| `src/lib/components/3d/PartHighlightLayer.svelte::#ffffff::def08004` | 3d-material | three.js hover emissive colour of the highlight material, not a CSS presentation colour. |
| `src/lib/components/3d/PartHighlightLayer.svelte::#ffd24a::78fff64e` | 3d-material | three.js outline colour used only until the theme's --color-primary resolves for WebGL. |
| `src/lib/components/3d/composition/theme-colors.svelte.ts::#8a8f98::f8038a64` | 3d-material | WebGL fallback read before the theme tokens resolve to colours three.js can use. |
| `src/lib/components/primitives/color-input/OklchColorInput.svelte::oklch(0::303b1dae` | data | lightness endpoint of the OKLCH channel track: the colour model's own range, computed from the picked chroma and hue. |
| `src/lib/components/primitives/color-input/OklchColorInput.svelte::oklch(1::303b1dae` | data | lightness endpoint of the OKLCH channel track: the colour model's own range, computed from the picked chroma and hue. |
| `src/routes/[[locale=locale]]/(public)/showcases/ui/components/_components/ContrastReadout.svelte::#000::6c4fe91a` | measurement | canvas probe reset before parsing a colour string, never rendered. |
| `src/routes/manifest.webmanifest/+server.ts::#cfd9e1::2e60b78b` | manifest | the web manifest takes literal colours (light --color-bg resolved to sRGB) at install time. |
| `src/routes/manifest.webmanifest/+server.ts::#cfd9e1::a563834a` | manifest | the web manifest takes literal colours (light --color-bg resolved to sRGB) at install time. |
| `src/routes/[[locale=locale]]/admin/mcp/+page.svelte::oklch(0::4287efa5` | domain-value | the swatch renders the stored colour value 'blue' of the MCP demo state, so it is data, not chrome. |
| `src/routes/[[locale=locale]]/admin/mcp/+page.svelte::oklch(0::b2038fad` | domain-value | the swatch renders the stored colour value 'red' of the MCP demo state, so it is data, not chrome. |
| `src/routes/[[locale=locale]]/admin/mcp/+page.svelte::oklch(0::9b42d98e` | domain-value | the swatch renders the stored colour value 'green' of the MCP demo state, so it is data, not chrome. |
| `src/routes/[[locale=locale]]/admin/mcp/+page.svelte::oklch(0::0a0aa32d` | domain-value | the swatch renders the stored colour value 'yellow' of the MCP demo state, so it is data, not chrome. |
| `src/routes/[[locale=locale]]/admin/mcp/+page.svelte::oklch(0::640dffaa` | domain-value | the swatch renders the stored colour value 'orange' of the MCP demo state, so it is data, not chrome. |
| `src/routes/[[locale=locale]]/admin/mcp/+page.svelte::oklch(0::052982de` | domain-value | the swatch renders the stored colour value 'purple' of the MCP demo state, so it is data, not chrome. |
| `src/lib/components/desk/DeskPreferencesDialog.svelte::rgba(0::d16df0b7` | desk | Desk refactor (D-14): the Desk's colours move with its refactor, owner ApeDevil. |
| `src/lib/components/desk/WorkspaceZone.svelte::rgb(0::180d00d6` | desk | Desk refactor (D-14): the Desk's colours move with its refactor, owner ApeDevil. |
| `src/lib/components/desk/WorkspaceZone.svelte::rgb(0::180d00d6#2` | desk | Desk refactor (D-14): the Desk's colours move with its refactor, owner ApeDevil. |
| `src/lib/components/desk/panels/explorer/TreeNode.svelte::white::a0bc78ae` | desk | Desk refactor (D-14): the Desk's colours move with its refactor, owner ApeDevil. |

### Data sources (8)

| Path | Reason |
|---|---|
| `src/lib/styles/random/palette-registry.ts` | palette definitions: the validated values the theme tokens are generated from |
| `src/lib/3d/customization.ts` | 3D materials: glTF variant and material colours of the models |
| `src/lib/server/notifications/email-theme-config.ts` | email: mail clients get no CSS variables; the one module that holds email colours |
| `src/lib/server/showcases/store/seed.ts` | sample content: the seeded demo image (an SVG gradient) |
| `src/lib/showcases/ax/demo.ts` | sample content: a code snippet shown as text |
| `src/routes/[[locale=locale]]/(public)/showcases/ui/components/_sections/GalleryCardSection.svelte` | sample content: generated placeholder slides for the gallery demo |
| `src/routes/[[locale=locale]]/(public)/showcases/ui/tables/_sections/ObservatorySection.svelte` | palette definition: the showcase demonstrates a table re-themed by overriding tokens locally |
| `src/routes/[[locale=locale]]/(public)/showcases/ui/components/_sections/ElevationSection.svelte` | palette definition: the showcase pins a fixed palette to compare elevation levels |

## Desk remainder (owner: ApeDevil, D-14)

56 controls and 4 colour literals are recorded with the `desk` disposition or kind. They move with the
Desk refactor; nothing in Stage 8D depends on them.
