import type { LabelFn } from '#lib/nav/types.ts';
import * as m from '#lib/paraglide/messages.js';
import type { DOCS_SECTIONS } from './sections.ts';

type DocsSectionHref = (typeof DOCS_SECTIONS)[number]['href'];

export const DOCS_SECTION_DESCRIPTIONS: Record<DocsSectionHref, LabelFn> = {
	'/docs/pattern-library': m.docs_section_pattern_library_description,
	'/docs/foundation': m.docs_section_foundation_description,
	'/docs/stack': m.docs_section_stack_description,
	'/docs/blueprint': m.docs_section_blueprint_description,
};
