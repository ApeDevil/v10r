// The 3D layout turns server rendering off for its WebGL pages. An explainer is text and SVG
// first, so this page turns it back on.
export const ssr = true;

export const load = ({ data }) => ({ ...data, title: 'Explainer laboratory - 3D Product Browser' });
