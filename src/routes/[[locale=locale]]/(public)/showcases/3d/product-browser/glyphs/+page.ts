// The 3D layout turns server rendering off for its WebGL pages. Glyphs are SVG first, so this
// page turns it back on: the specimens are in the HTML before any script runs.
export const ssr = true;

export const load = ({ data }) => ({ ...data, title: 'Glyph specimens - 3D Product Browser' });
