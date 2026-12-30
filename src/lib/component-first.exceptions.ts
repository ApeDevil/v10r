/**
 * Native controls that stay native, each with its disposition (component-first gate).
 *
 * The gate (`component-first.gate.test.ts`) lists every native `<button>`, `<input>`, `<select>`,
 * `<textarea>` and ARIA widget role outside the primitive layer and fails on one that has no entry
 * here, and on an entry whose control is gone. Identities come from `native-controls.ts`: file,
 * signature and a digest of the tag's behaviour-bearing attributes, so moving or restyling a
 * control keeps its entry, and a new or changed control needs a decision.
 *
 * Dispositions:
 * - `specialized`: the control is the reason its component exists (a drag handle, an SVG node, a
 *   dual-mode sidebar action); no primitive expresses it and wrapping it would only hide it.
 * - `justified`: the native element is required (a honeypot, a drop zone, a hidden form carrier,
 *   a diagnostic comparing native and primitive), or a named follow-up is recorded in `why`.
 * - `desk`: coordinated with the Desk refactor; allowed only under Desk paths.
 *
 * Not allowed here: hidden inputs, headless trigger children (`{...props}`) and the primitive
 * layer, which `native-controls.ts` recognises itself.
 */

export type ControlDisposition =
	| { disposition: 'specialized' | 'justified'; why: string }
	| { disposition: 'desk'; why: string };

const DESK: ControlDisposition = {
	disposition: 'desk',
	why: 'Desk refactor (D-14): ApeDevil plans to refactor the Desk altogether; its controls move with it, owner ApeDevil.',
};

export const COMPONENT_FIRST_EXCEPTIONS: Record<string, ControlDisposition> = {
	'src/lib/components/3d/PartPhotoGallery.svelte::button::c453ccf7': {
		disposition: 'specialized',
		why: 'Image thumbnail that opens the lightbox; the content is the photo.',
	},
	'src/lib/components/3d/SceneCard.svelte::button::c9ffde06': {
		disposition: 'specialized',
		why: 'Media card: the whole preview card opens the 3D viewer and owns its focus return.',
	},
	'src/lib/components/3d/ViewerOverlay.svelte::button::23d048cf': {
		disposition: 'justified',
		why: 'Chips over the 3D canvas: TagSelectable semantics fit, but its surface look does not sit on the frosted media overlay. Follow-up: a TagSelectable overlay variant.',
	},
	'src/lib/components/3d/ViewerOverlay.svelte::button::2243fb83': {
		disposition: 'justified',
		why: 'Chips over the 3D canvas: TagSelectable semantics fit, but its surface look does not sit on the frosted media overlay. Follow-up: a TagSelectable overlay variant.',
	},
	'src/lib/components/blog/embeds/SceneEmbed.svelte::button::cf36dc27': {
		disposition: 'specialized',
		why: 'Click-to-activate overlay covering a 3D embed so scrolling past it never captures the wheel; it is a surface, not a button look.',
	},
	'src/lib/components/composites/gallery-card/GalleryCard.svelte::button::58052774': {
		disposition: 'specialized',
		why: 'Image thumbnail strip with a roving tabindex and arrow keys owned by the gallery; the content is the image itself.',
	},
	'src/lib/components/composites/nav-section/NavSection.svelte::button::b27e74e0': {
		disposition: 'specialized',
		why: 'Scroll-spy section chip: `aria-current`, `data-section` and focus-scroll are its contract; TagSelectable is an `aria-pressed` toggle, the wrong semantics for navigation.',
	},
	'src/lib/components/composites/nav-tab/NavTab.svelte::a[role=tab]::6abfdf1c': {
		disposition: 'specialized',
		why: 'The canonical section-tab link (F-3): navigation rendered as tabs must stay an `<a href>`, which bits-ui Tabs (panel switching) is not.',
	},
	'src/lib/components/composites/reorderable-panes/PaneTabBar.svelte::button::e3749b82': {
		disposition: 'specialized',
		why: 'Drag handle: pointer capture plus keyboard reordering is the control; no primitive is a drag handle.',
	},
	'src/lib/components/composites/split-button/SplitButton.svelte::button::53f74226': {
		disposition: 'specialized',
		why: 'SplitButton defines the split control: its main half is the button the composite exists to join to a menu.',
	},
	'src/lib/components/composites/tag-input/TagInput.svelte::input[type=text]::953ee0f2': {
		disposition: 'specialized',
		why: "The token-entry field inside the tag composite: chips and caret share one bordered field, so Input's own field chrome would nest a field in a field.",
	},
	'src/lib/components/desk/DeskPreferencesDialog.svelte::input::55320401': DESK,
	'src/lib/components/desk/DockActivityBar.svelte::button::9aa24726': DESK,
	'src/lib/components/desk/DockActivityBar.svelte::button::9e45dc08': DESK,
	'src/lib/components/desk/DockMobileBar.svelte::button::1fa61419': DESK,
	'src/lib/components/desk/DockMobileCommandsDrawer.svelte::button::90fc61c0': DESK,
	'src/lib/components/desk/DockMobileControls.svelte::button::ce6ef416': DESK,
	'src/lib/components/desk/DockMobileControls.svelte::button::8f07d4a4': DESK,
	'src/lib/components/desk/DockMobilePanelsDrawer.svelte::button::8021086c': DESK,
	'src/lib/components/desk/DockMobilePanelsDrawer.svelte::button::d62cff9b': DESK,
	'src/lib/components/desk/DockMobilePanelsDrawer.svelte::button::693b0b2e': DESK,
	'src/lib/components/desk/DockMobilePanelsDrawer.svelte::button::183d764a': DESK,
	'src/lib/components/desk/DockMobilePanelsDrawer.svelte::button::fc073120': DESK,
	'src/lib/components/desk/DockMobilePanelsDrawer.svelte::button::7848731d': DESK,
	'src/lib/components/desk/DockMobilePanelsDrawer.svelte::button::60f6d7e1': DESK,
	'src/lib/components/desk/DockMobileTabs.svelte::button::24f0dec0': DESK,
	'src/lib/components/desk/DockMobileView.svelte::button::dda647a1': DESK,
	'src/lib/components/desk/DockResizeHandle.svelte::div[role=slider]::25097a71': DESK,
	'src/lib/components/desk/DockTabBar.svelte::button[role=tab]::9631a622': DESK,
	'src/lib/components/desk/DockTabBar.svelte::button::7f6208d5': DESK,
	'src/lib/components/desk/WorkspaceZone.svelte::button[role=tab]::1b8e0207': DESK,
	'src/lib/components/desk/WorkspaceZone.svelte::button::d0c1976b': DESK,
	'src/lib/components/desk/WorkspaceZone.svelte::button::07e76a26': DESK,
	'src/lib/components/desk/WorkspaceZone.svelte::input[type=text]::ab8721b5': DESK,
	'src/lib/components/desk/WorkspaceZone.svelte::button::1169fba4': DESK,
	'src/lib/components/desk/WorkspaceZone.svelte::input[type=text]::8e084bf8': DESK,
	'src/lib/components/desk/WorkspaceZone.svelte::button::28a3f762': DESK,
	'src/lib/components/desk/WorkspaceZone.svelte::button::09950f42': DESK,
	'src/lib/components/desk/panels/bot/BotProviderSection.svelte::button::57b63816': DESK,
	'src/lib/components/desk/panels/bot/BotProviderSection.svelte::button::c020f123': DESK,
	'src/lib/components/desk/panels/bot/BotStorageSection.svelte::select::656a47aa': DESK,
	'src/lib/components/desk/panels/bot/BotStorageSection.svelte::button::a7b11a95': DESK,
	'src/lib/components/desk/panels/bot/BotStorageSection.svelte::button::68e87395': DESK,
	'src/lib/components/desk/panels/bot/ChatPanel.svelte::button::e47a7b62': DESK,
	'src/lib/components/desk/panels/editor/EditorPanel.svelte::button::ce008a22': DESK,
	'src/lib/components/desk/panels/editor/MarkdownSource.svelte::textarea::1cc6072a': DESK,
	'src/lib/components/desk/panels/editor/MetadataDrawer.svelte::button::0e20e0b2': DESK,
	'src/lib/components/desk/panels/editor/MetadataDrawer.svelte::textarea::d8e18903': DESK,
	'src/lib/components/desk/panels/editor/MetadataDrawer.svelte::button::14ad5f6a': DESK,
	'src/lib/components/desk/panels/editor/MetadataDrawer.svelte::button::60180fcf': DESK,
	'src/lib/components/desk/panels/explorer/ExplorerBreadcrumb.svelte::button::e10759f4': DESK,
	'src/lib/components/desk/panels/explorer/ExplorerPanel.svelte::input[type=file]::aed25a1b': DESK,
	'src/lib/components/desk/panels/explorer/ExplorerPanel.svelte::input[type=file]::f5d95c5e': DESK,
	'src/lib/components/desk/panels/explorer/ExplorerPanel.svelte::input[type=text]::22ecba43': DESK,
	'src/lib/components/desk/panels/explorer/ExplorerPanel.svelte::button::007f6516': DESK,
	'src/lib/components/desk/panels/explorer/ExplorerPanel.svelte::button::27aa213c': DESK,
	'src/lib/components/desk/panels/explorer/ExplorerPreview.svelte::button::c8591878': DESK,
	'src/lib/components/desk/panels/explorer/MoveToDialog.svelte::input[type=text]::06f95e5f': DESK,
	'src/lib/components/desk/panels/explorer/MoveToDialog.svelte::button[role=option]::38e95e3e': DESK,
	'src/lib/components/desk/panels/explorer/TreeNode.svelte::button::a9f49cd2': DESK,
	'src/lib/components/desk/panels/explorer/TreeNode.svelte::input::54b8c33a': DESK,
	'src/lib/components/desk/panels/explorer/TreeNode.svelte::button::36138363': DESK,
	'src/lib/components/desk/panels/explorer/TreeNode.svelte::input::54b8c33a#2': DESK,
	'src/lib/components/desk/panels/explorer/TreeNode.svelte::button::9c773951': DESK,
	'src/lib/components/desk/panels/explorer/TreeNode.svelte::button::e99a25a8': DESK,
	'src/lib/components/desk/panels/explorer/TreeNode.svelte::button::3eb05f42': DESK,
	'src/lib/components/desk/panels/spreadsheet/SpreadsheetFormulaBar.svelte::textarea::217dbe1c': DESK,
	'src/lib/components/desk/panels/spreadsheet/SpreadsheetGrid.svelte::textarea::0c94fdec': DESK,
	'src/lib/components/shell/SidebarAction.svelte::button::d77a858c': {
		disposition: 'specialized',
		why: "SidebarAction defines the sidebar's dual-mode action button (rail icon, expanded row); Search, Velo, Theme and Shuffle render through it.",
	},
	'src/lib/components/shell/UserMenu.svelte::button::7a15a297': {
		disposition: 'specialized',
		why: "It stands in for the account menu's trigger until the menu is downloaded, with the same classes, so nothing moves when the trigger takes its place.",
	},
	'src/lib/components/viz/graph/dag/DagGraph.svelte::g[role=button]::1bd17446': {
		disposition: 'specialized',
		why: 'SVG node: HTML components cannot live inside SVG; the node is a focusable `<g role="button">` with its own keyboard handling.',
	},
	'src/lib/components/viz/graph/network/NetworkGraph.svelte::g[role=button]::df558481': {
		disposition: 'specialized',
		why: 'SVG node: HTML components cannot live inside SVG; the node is a focusable `<g role="button">` with its own keyboard handling.',
	},
	'src/lib/components/viz/graph/sankey/SankeyDiagram.svelte::g[role=button]::5ef45439': {
		disposition: 'specialized',
		why: 'SVG node: HTML components cannot live inside SVG; the node is a focusable `<g role="button">` with its own keyboard handling.',
	},
	'src/lib/components/viz/graph/tree/TreeGraph.svelte::g[role=button]::85ca149b': {
		disposition: 'specialized',
		why: 'SVG node: HTML components cannot live inside SVG; the node is a focusable `<g role="button">` with its own keyboard handling.',
	},
	'src/lib/components/viz/timeline/Waterfall.svelte::button::2de5054d': {
		disposition: 'specialized',
		why: 'Timeline bar positioned and sized by its timing; activating it selects the span.',
	},
	'src/routes/(dev)/keyboard-diagnostics/+page.svelte::input[type=text]::6467cc27': {
		disposition: 'justified',
		why: 'Developer diagnostic that compares native fields with the Input primitive on purpose.',
	},
	'src/routes/(dev)/keyboard-diagnostics/+page.svelte::input[type=text]::25be5cee': {
		disposition: 'justified',
		why: 'Developer diagnostic that compares native fields with the Input primitive on purpose.',
	},
	'src/routes/(dev)/keyboard-diagnostics/+page.svelte::textarea::51e700b3': {
		disposition: 'justified',
		why: 'Developer diagnostic that compares native fields with the Input primitive on purpose.',
	},
	'src/routes/[[locale=locale]]/(public)/feedback/+page.svelte::input[type=text]::7af6c60e': {
		disposition: 'justified',
		why: 'Honeypot field: it must be a plain native input that people never see and bots fill.',
	},
	'src/routes/[[locale=locale]]/(public)/showcases/db/storage/transfer/+page.svelte::input[type=file]::318895b6': {
		disposition: 'justified',
		why: 'Drop zone: the native file input covers the zone so a drop lands on it; FileInput is a button, not a drop target.',
	},
	'src/routes/[[locale=locale]]/(public)/showcases/external-service/+page.svelte::input[type=text]::07aa9b10': {
		disposition: 'justified',
		why: 'Honeypot field: it must be a plain native input that people never see and bots fill.',
	},
	'src/routes/[[locale=locale]]/(public)/showcases/name-check/+page.svelte::input[type=text]::f83849e2': {
		disposition: 'justified',
		why: 'Honeypot field: it must be a plain native input that people never see and bots fill.',
	},
	'src/routes/[[locale=locale]]/(public)/showcases/notifications/send/+page.svelte::button::8dc3baa3': {
		disposition: 'specialized',
		why: "Quick-send card: each card is its form's submit button with icon, title and description.",
	},
	'src/routes/[[locale=locale]]/(public)/showcases/toolkits/image-kit/_components/CropStudio.svelte::button::c4f2810a':
		{
			disposition: 'specialized',
			why: 'Draggable crop frame: pointer and arrow-key move/resize on the image are the control.',
		},
	'src/routes/[[locale=locale]]/(public)/showcases/toolkits/image-metadata/+page.svelte::input[type=checkbox]::f69b8c57':
		{
			disposition: 'justified',
			why: 'Hidden form carrier (`sr-only`, `aria-hidden`) bound to the Superform; the visible control is elsewhere.',
		},
	'src/routes/[[locale=locale]]/(public)/showcases/ui/tables/_sections/FolioSection.svelte::button::b4e177a0': {
		disposition: 'specialized',
		why: 'Group header row of the grouped table: a disclosure spanning the row, demonstrated by the showcase itself.',
	},
	'src/routes/[[locale=locale]]/(public)/showcases/ui/typography/_components/FontPicker.svelte::button[role=tab]::2351fbbf':
		{
			disposition: 'justified',
			why: 'Category tabs that filter one list (no separate panels); bits-ui Tabs needs a panel per tab.',
		},
	'src/routes/[[locale=locale]]/(public)/showcases/workers/_components/ThreadDemo.svelte::input[type=file]::a5208bca': {
		disposition: 'justified',
		why: 'Drop zone: the native file input covers the zone so a drop lands on it; FileInput is a button, not a drop target.',
	},
	'src/routes/[[locale=locale]]/admin/notifications/+page.svelte::input[type=radio]::c8d3875f': {
		disposition: 'justified',
		why: 'Native radio inside a segmented label set, posted by the compose form; RadioGroup would replace the segmented look the admin form uses for severity.',
	},
	'src/lib/components/experiences/ParameterFields.svelte::select::d93e6b03': {
		disposition: 'justified',
		why: "Declarative WebMCP derives a tool parameter enum from a native <select>'s options (Chrome declarative API); a custom listbox exposes none. Also keeps the GET form working without JavaScript.",
	},
};
