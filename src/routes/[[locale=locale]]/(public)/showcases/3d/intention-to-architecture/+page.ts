// The 3D section renders in the browser only (`../+layout.ts`); this page is the exception: its
// first frame and every chapter's still picture are in the document before any script runs.
export const ssr = true;

export const load = ({ data }) => ({ ...data, title: 'From Intention to Architecture - 3D' });
