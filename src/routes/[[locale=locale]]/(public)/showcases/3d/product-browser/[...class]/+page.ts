// The 3D layout turns server rendering off for its WebGL pages. The browser is SVG first:
// every class address answers with its glyphs in the HTML, and 3D is added on top.
export const ssr = true;

export const load = ({ data }) => ({
	...data,
	title: `${data.classes.find((productClass) => productClass.id === data.classId)?.label ?? 'Heat Pump'} - 3D Product Browser`,
});
