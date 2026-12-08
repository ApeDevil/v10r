/**
 * The six perspectives of the Code Garden page (`/code-garden`): its tabs, fragments and headings
 * read from this one list. Order = display order; the first is the default. A perspective is a
 * fragment of the one file (`/code-garden#health`), never a query, so the six are one prerendered
 * page. The main navigation links the page alone, like the Ontology and Cost Efficiency.
 */
import * as m from '#lib/paraglide/messages.js';

export type GardenPerspectiveId = 'philosophy' | 'structure' | 'knowledge' | 'expression' | 'cultivation' | 'health';

export interface GardenPerspective {
	id: GardenPerspectiveId;
	title: typeof m.garden_tab_philosophy;
	/** The question the perspective answers, shown under the tabs. */
	question: typeof m.garden_tab_philosophy;
	icon: string;
}

export const GARDEN_PERSPECTIVES: readonly GardenPerspective[] = [
	{
		id: 'philosophy',
		title: m.garden_tab_philosophy,
		question: m.garden_tab_philosophy_question,
		icon: 'i-lucide-sprout',
	},
	{
		id: 'structure',
		title: m.garden_tab_structure,
		question: m.garden_tab_structure_question,
		icon: 'i-lucide-network',
	},
	{
		id: 'knowledge',
		title: m.garden_tab_knowledge,
		question: m.garden_tab_knowledge_question,
		icon: 'i-lucide-library',
	},
	{
		id: 'expression',
		title: m.garden_tab_expression,
		question: m.garden_tab_expression_question,
		icon: 'i-lucide-code',
	},
	{
		id: 'cultivation',
		title: m.garden_tab_cultivation,
		question: m.garden_tab_cultivation_question,
		icon: 'i-lucide-refresh-cw',
	},
	{ id: 'health', title: m.garden_tab_health, question: m.garden_tab_health_question, icon: 'i-lucide-heart-pulse' },
];
