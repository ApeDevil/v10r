import type { DocSection } from '#lib/docs/types.ts';
import type { Locale } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';

const WORDS = {
	foundation: [m.docs_section_foundation_title, m.docs_section_foundation_description],
	stack: [m.docs_section_stack_title, m.docs_section_stack_description],
	blueprint: [m.docs_section_blueprint_title, m.docs_section_blueprint_description],
} as const satisfies Partial<Record<DocSection, unknown>>;

/** The heading of a section's page and its place under Patterns, in the reader's language. */
export function sectionHead(section: keyof typeof WORDS, locale: Locale) {
	const [heading, description] = WORDS[section];
	const patterns = m.nav_patterns({}, { locale });
	const title = heading({}, { locale });
	return {
		title: `${title} — ${patterns}`,
		head: {
			title,
			description: description({}, { locale }),
			breadcrumbs: [
				{ label: m.nav_home({}, { locale }), href: '/' },
				{ label: patterns, href: '/docs/pattern-library' },
				{ label: title },
			],
		},
	};
}
