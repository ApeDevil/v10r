// The 3D layout turns server rendering off for its WebGL pages; this page is plain HTML.
export const ssr = true;

export const load = ({ data }) => ({ ...data, title: 'Portable experience - 3D Product Browser' });
