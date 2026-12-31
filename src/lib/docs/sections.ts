/**
 * The four parts of Patterns — ONE list read by the tab row on top of each part's page and by the
 * navigation registry (the children of the Patterns row), so the two cannot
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
		title: m.nav_patterns,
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
