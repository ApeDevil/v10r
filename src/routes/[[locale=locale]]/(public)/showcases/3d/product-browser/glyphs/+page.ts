// The 3D layout turns server rendering off for its WebGL pages. Glyphs are SVG first, so this
// page turns it back on: the specimens are in the HTML before any script runs.
export const ssr = true;

export const load = async ({ data }) => ({
	...data,
	title: 'Glyph specimens - 3D Product Browser',
	// The explanation component is fetched only by an address that asks for an explanation.
	Explanation: data.explained ? (await import('#lib/components/3d/explainers/Explanation.svelte')).default : undefined,
});
