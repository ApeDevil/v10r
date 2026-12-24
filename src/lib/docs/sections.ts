/**
 * The docs hub's four sections — ONE list read by the hub page (cards) and the
 * navigation registry (the Docs flyout / drawer children), so the two cannot
 * drift. Order = display order.
 */

import type { LabelFn } from '#lib/nav/types.ts';
import * as m from '#lib/paraglide/messages.js';

interface DocsSection {
	href: `/docs/${string}`;
	icon: string;
	title: LabelFn;
}

export const DOCS_SECTIONS = [
	{
		href: '/docs/pattern-library',
		icon: 'i-lucide-library',
		title: m.docs_section_pattern_library_title,
	},
	{
		href: '/docs/foundation',
		icon: 'i-lucide-compass',
		title: m.docs_section_foundation_title,
	},
	{
		href: '/docs/stack',
		icon: 'i-lucide-layers',
		title: m.docs_section_stack_title,
	},
	{
		href: '/docs/blueprint',
		icon: 'i-lucide-map',
		title: m.docs_section_blueprint_title,
	},
] as const satisfies readonly DocsSection[];
