import { error } from '@sveltejs/kit';
import { renderDoc } from '#lib/server/docs/loader.ts';

export const load = async ({ params }) => {
	const rendered = await renderDoc('foundation', params.slug);
	if (!rendered) throw error(404, 'Doc not found');
	return {
		title: `${rendered.entry.title} — Patterns`,
		entry: rendered.entry,
		html: rendered.html,
		toc: rendered.toc,
		wholeReading: rendered.wholeReading,
	};
};
