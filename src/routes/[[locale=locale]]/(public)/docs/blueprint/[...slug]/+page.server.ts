import { error } from '@sveltejs/kit';
import { renderDoc } from '#lib/server/docs/loader.ts';
import { NARRATIVE_DOC, withSpatialNarrative } from './spatial-narrative.ts';

export const load = async ({ params, locals }) => {
	const rendered = await renderDoc('blueprint', params.slug);
	if (!rendered) throw error(404, 'Doc not found');
	return {
		title: `${rendered.entry.title} — Docs`,
		entry: rendered.entry,
		// One page opens with a spatial narrative, written in the build for the page's locale.
		html: params.slug === NARRATIVE_DOC ? withSpatialNarrative(rendered.html, locals.locale) : rendered.html,
		toc: rendered.toc,
	};
};
