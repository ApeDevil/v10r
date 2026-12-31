import type { DocSection } from '#lib/docs/types.ts';
import type { Locale } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';

const WORDS = {
	foundation: [m.docs_section_foundation_title, m.docs_section_foundation_description],
	stack: [m.docs_section_stack_title, m.docs_section_stack_description],
	blueprint: [m.docs_section_blueprint_title, m.docs_section_blueprint_description],
} as const satisfies Partial<Record<DocSection, unknown>>;

/** The document title and the lead of a section's page, in the reader's language. */
export function sectionHead(section: keyof typeof WORDS, locale: Locale) {
	const [title, description] = WORDS[section];
	return {
		title: `${title({}, { locale })} — ${m.nav_patterns({}, { locale })}`,
		description: description({}, { locale }),
	};
}
