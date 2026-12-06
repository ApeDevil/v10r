/**
 * The sections of the Cost-Efficient Design page (`/ced`): its contents list, anchors and headings
 * read from ONE list, so they cannot drift. Order = display order. A later part of the page (an
 * interactive part) becomes an entry here when it exists, never before: the list names only what
 * the page shows. The main navigation links the page alone, like the Ontology, and keeps these
 * labels out of the shell every page loads. The page's server load resolves the titles in the
 * build, so no script carries them.
 */
import * as m from '#lib/paraglide/messages.js';

export type CedSectionId =
	| 'purpose'
	| 'discipline'
	| 'complexity'
	| 'lab'
	| 'amplification'
	| 'limits'
	| 'safety'
	| 'patterns'
	| 'guidance';

export interface CedSection {
	id: CedSectionId;
	title: typeof m.ced_section_purpose;
}

export const CED_SECTIONS: readonly CedSection[] = [
	{ id: 'purpose', title: m.ced_section_purpose },
	{ id: 'discipline', title: m.ced_section_discipline },
	{ id: 'complexity', title: m.ced_section_complexity },
	{ id: 'lab', title: m.ced_section_lab },
	{ id: 'amplification', title: m.ced_section_amplification },
	{ id: 'limits', title: m.ced_section_limits },
	{ id: 'safety', title: m.ced_section_safety },
	{ id: 'patterns', title: m.ced_section_patterns },
	{ id: 'guidance', title: m.ced_section_guidance },
];
