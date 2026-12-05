// The 3D layout turns server rendering off for its WebGL pages. The browser is SVG first:
// every class address answers with its glyphs in the HTML, and 3D is added on top.
export const ssr = true;

/**
 * The explainer's own code travels like its content: only with an address that asks for an
 * explanation. An ordinary visit to a class never fetches it.
 */
export const load = async ({ data }) => ({
	...data,
	title: `${data.classes.find((productClass) => productClass.id === data.classId)?.label ?? 'Heat Pump'} - 3D Product Browser`,
	ExplainerPanel: data.explained
		? (await import('#lib/components/3d/explainers/ExplainerPanel.svelte')).default
		: undefined,
});
