import { error } from '@sveltejs/kit';
import { renderDoc } from '#lib/server/docs/loader.ts';
import { workflowsApplying } from '#lib/server/workflows/index.ts';
import { findWorkflow } from '#lib/workflows/catalog.ts';

export const load = async ({ params }) => {
	const rendered = await renderDoc('pattern-library', params.slug);
	if (!rendered) throw error(404, 'Doc not found');
	return {
		title: `${rendered.entry.title} — Docs`,
		entry: rendered.entry,
		html: rendered.html,
		toc: rendered.toc,
		/** Workflow pages that declare they apply this record, derived from their declarations. */
		appliedBy: workflowsApplying(params.slug).map((entry) => ({
			...entry,
			title: findWorkflow(entry.slug)?.title() ?? entry.slug,
		})),
	};
};
