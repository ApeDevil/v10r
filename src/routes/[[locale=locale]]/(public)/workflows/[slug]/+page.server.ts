import { error } from '@sveltejs/kit';
import { patternsAppliedBy, renderWorkflowTutorial } from '#lib/server/workflows/index.ts';

export const load = async ({ params, locals }) => {
	const rendered = await renderWorkflowTutorial(params.slug, locals.locale);
	if (!rendered) throw error(404, 'Workflow not found');
	return {
		title: `${rendered.card.title()} — Workflows`,
		slug: rendered.card.slug,
		html: rendered.html,
		/** The tutorial's own language: the reader's locale, or English where it has no translation. */
		lang: rendered.locale,
		toc: rendered.toc,
		wholeReading: rendered.wholeReading,
		/** The records this page declares it applies (`pattern-references.ts`), with derived maturity. */
		patternsApplied: patternsAppliedBy(rendered.card.slug),
	};
};
