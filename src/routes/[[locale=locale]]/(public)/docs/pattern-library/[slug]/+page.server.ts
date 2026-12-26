import { error } from '@sveltejs/kit';
import type { Locale } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { renderDoc } from '#lib/server/docs/loader.ts';
import {
	liveDemoOf,
	PATTERN_BY_ID,
	type PatternRecord,
	patternUse,
	plainWordsOf,
	plateOf,
} from '#lib/server/patterns/index.ts';
import { workflowsApplying } from '#lib/server/workflows/index.ts';
import { findWorkflow } from '#lib/workflows/catalog.ts';

function patternLead(record: PatternRecord, locale: Locale) {
	const opts = { locale };
	return {
		plate: plateOf(record),
		live: liveDemoOf(record),
		buildable: record.kind === 'pattern',
		use: patternUse(record),
		copy: {
			seeLive: m.docs_pattern_finder_see_live({}, opts),
			when: m.docs_pattern_page_when({}, opts),
			avoid: m.docs_pattern_page_avoid({}, opts),
			useTitle: m.docs_pattern_page_use_title({}, opts),
			useLead: m.docs_pattern_page_use_lead({}, opts),
			prompt: m.docs_pattern_page_use_prompt({ title: record.title, id: record.id }, opts),
			connect: m.docs_pattern_page_connect({}, opts),
			needs: m.docs_pattern_page_needs({}, opts),
			neededBy: m.docs_pattern_page_needed_by({}, opts),
			services: m.docs_pattern_page_services({}, opts),
			details: m.docs_pattern_page_details({}, opts),
			copy: m.composites_copy_block_copy({}, opts),
			copied: m.composites_copy_block_copied({}, opts),
		},
	};
}

export const load = async ({ params, locals: { locale } }) => {
	const rendered = await renderDoc('pattern-library', params.slug);
	if (!rendered) throw error(404, 'Doc not found');
	const record = PATTERN_BY_ID.get(params.slug);
	return {
		title: `${rendered.entry.title} — Docs`,
		entry: rendered.entry,
		html: rendered.html,
		toc: rendered.toc,
		wholeReading: rendered.wholeReading,
		plain: record && plainWordsOf(record.id),
		lead: record ? patternLead(record, locale) : null,
		appliedBy: workflowsApplying(params.slug).map((entry) => ({
			...entry,
			title: findWorkflow(entry.slug)?.title() ?? entry.slug,
		})),
	};
};
