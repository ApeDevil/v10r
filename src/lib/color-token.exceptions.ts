/**
 * What the colour-token gate (`color-token.gate.test.ts`) accepts as a literal colour: sources
 * whose colours are data, not presentation, and single literals that are not presentation
 * colours. Each entry says why. A presentation colour never belongs here: it becomes a token in
 * `src/app.css`.
 */

/** Files whose colours are data (by path), with the reason. */
export const COLOR_DATA_SOURCES: Readonly<Record<string, string>> = {
	'src/lib/styles/random/palette-registry.ts':
		'palette definitions: the validated values the theme tokens are generated from',
	'src/lib/3d/customization.ts': '3D materials: glTF variant and material colours of the models',
	'src/lib/components/3d/holograms/hologram-palette.ts': '3D materials: light and glass of the hologram stage',
	'src/lib/server/notifications/email-theme-config.ts':
		'email: mail clients get no CSS variables; the one module that holds email colours',
	'src/lib/server/showcases/store/seed.ts': 'sample content: the seeded demo image (an SVG gradient)',
	'src/lib/showcases/ax/demo.ts': 'sample content: a code snippet shown as text',
	'src/routes/[[locale=locale]]/(public)/showcases/ui/components/_sections/GalleryCardSection.svelte':
		'sample content: generated placeholder slides for the gallery demo',
	'src/routes/[[locale=locale]]/(public)/showcases/ui/tables/_sections/ObservatorySection.svelte':
		'palette definition: the showcase demonstrates a table re-themed by overriding tokens locally',
};

export type ColorExceptionKind =
	| 'data'
	| 'visualization'
	| '3d-material'
	| 'measurement'
	| 'domain-value'
	| 'manifest'
	/** Only for files under `src/lib/components/desk/`. */
	| 'desk';

export interface ColorLiteralException {
	/** The identity `color-literals.ts` gives the occurrence. */
	id: string;
	kind: ColorExceptionKind;
	reason: string;
}

export const COLOR_LITERAL_EXCEPTIONS: readonly ColorLiteralException[] = [
	{
		id: 'src/lib/server/shiki.ts::#66707b::4d3da531',
		kind: 'data',
		reason: "the comment colour inside Shiki's light theme, named here only to be replaced by --color-muted.",
	},
	{
		id: 'src/lib/components/3d/PartHighlightLayer.svelte::#ffffff::def08004',
		kind: '3d-material',
		reason: 'three.js hover emissive colour of the highlight material, not a CSS presentation colour.',
	},
	{
		id: 'src/lib/components/3d/PartHighlightLayer.svelte::#ffd24a::78fff64e',
		kind: '3d-material',
		reason: "three.js outline colour used only until the theme's --color-primary resolves for WebGL.",
	},
	{
		id: 'src/lib/components/3d/composition/theme-colors.svelte.ts::#8a8f98::f8038a64',
		kind: '3d-material',
		reason: 'WebGL fallback read before the theme tokens resolve to colours three.js can use.',
	},
	{
		id: 'src/lib/components/primitives/color-input/OklchColorInput.svelte::oklch(0::303b1dae',
		kind: 'data',
		reason:
			"lightness endpoint of the OKLCH channel track: the colour model's own range, computed from the picked chroma and hue.",
	},
	{
		id: 'src/lib/components/primitives/color-input/OklchColorInput.svelte::oklch(1::303b1dae',
		kind: 'data',
		reason:
			"lightness endpoint of the OKLCH channel track: the colour model's own range, computed from the picked chroma and hue.",
	},
	{
		id: 'src/routes/[[locale=locale]]/(public)/showcases/ui/components/_components/ContrastReadout.svelte::#000::6c4fe91a',
		kind: 'measurement',
		reason: 'canvas probe reset before parsing a colour string, never rendered.',
	},
	{
		id: 'src/routes/[[locale=locale]]/manifest.webmanifest/+server.ts::#cfd9e1::2e60b78b',
		kind: 'manifest',
		reason: 'the web manifest takes literal colours (light --color-bg resolved to sRGB) at install time.',
	},
	{
		id: 'src/routes/[[locale=locale]]/manifest.webmanifest/+server.ts::#cfd9e1::a563834a',
		kind: 'manifest',
		reason: 'the web manifest takes literal colours (light --color-bg resolved to sRGB) at install time.',
	},
	{
		id: 'src/routes/[[locale=locale]]/admin/mcp/+page.svelte::oklch(0::4287efa5',
		kind: 'domain-value',
		reason: "the swatch renders the stored colour value 'blue' of the MCP demo state, so it is data, not chrome.",
	},
	{
		id: 'src/routes/[[locale=locale]]/admin/mcp/+page.svelte::oklch(0::b2038fad',
		kind: 'domain-value',
		reason: "the swatch renders the stored colour value 'red' of the MCP demo state, so it is data, not chrome.",
	},
	{
		id: 'src/routes/[[locale=locale]]/admin/mcp/+page.svelte::oklch(0::9b42d98e',
		kind: 'domain-value',
		reason: "the swatch renders the stored colour value 'green' of the MCP demo state, so it is data, not chrome.",
	},
	{
		id: 'src/routes/[[locale=locale]]/admin/mcp/+page.svelte::oklch(0::0a0aa32d',
		kind: 'domain-value',
		reason: "the swatch renders the stored colour value 'yellow' of the MCP demo state, so it is data, not chrome.",
	},
	{
		id: 'src/routes/[[locale=locale]]/admin/mcp/+page.svelte::oklch(0::640dffaa',
		kind: 'domain-value',
		reason: "the swatch renders the stored colour value 'orange' of the MCP demo state, so it is data, not chrome.",
	},
	{
		id: 'src/routes/[[locale=locale]]/admin/mcp/+page.svelte::oklch(0::052982de',
		kind: 'domain-value',
		reason: "the swatch renders the stored colour value 'purple' of the MCP demo state, so it is data, not chrome.",
	},
	{
		id: 'src/lib/components/desk/DeskPreferencesDialog.svelte::rgba(0::d16df0b7',
		kind: 'desk',
		reason: "Desk refactor (D-14): the Desk's colours move with its refactor, owner ApeDevil.",
	},
	{
		id: 'src/lib/components/desk/WorkspaceZone.svelte::rgb(0::180d00d6',
		kind: 'desk',
		reason: "Desk refactor (D-14): the Desk's colours move with its refactor, owner ApeDevil.",
	},
	{
		id: 'src/lib/components/desk/WorkspaceZone.svelte::rgb(0::180d00d6#2',
		kind: 'desk',
		reason: "Desk refactor (D-14): the Desk's colours move with its refactor, owner ApeDevil.",
	},
	{
		id: 'src/lib/components/desk/panels/explorer/TreeNode.svelte::white::a0bc78ae',
		kind: 'desk',
		reason: "Desk refactor (D-14): the Desk's colours move with its refactor, owner ApeDevil.",
	},
];
