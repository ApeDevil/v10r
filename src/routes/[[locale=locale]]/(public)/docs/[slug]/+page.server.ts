import { error } from '@sveltejs/kit';
import { renderRootDoc } from '#lib/server/docs/loader.ts';

// Serves the repo-root entry-point docs (ROOT_DOCS: system-abstraction,
// codebase-organization) as rendered pages — they live outside the manifest,
// so the section routes can't reach them. Static section dirs win the route
// match, so this only ever sees the leftover /docs/<slug> shapes.
export const load = async ({ params }) => {
	const rendered = await renderRootDoc(params.slug);
	if (!rendered) throw error(404, 'Doc not found');
	return {
		title: `${rendered.doc.title} — Patterns`,
		doc: rendered.doc,
		html: rendered.html,
		toc: rendered.toc,
		wholeReading: rendered.wholeReading,
	};
};
