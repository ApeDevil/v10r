/**
 * Workflow catalog — the single source of truth for the /workflows hub, the nav
 * flyout and the sitemap.
 *
 * A workflow is a step-by-step pattern for real work that doubles as a tutorial:
 * the page teaches it, and the reader repeats it on their own files. Workflows are
 * grouped by category (the hub's sections). Adding a category means one entry in
 * `workflowCategories`; adding a workflow means one entry in `workflows` plus its
 * tutorials at `content/workflows/<category>/<slug>/<locale>.md` (English is the fallback
 * and the one the chatbot's docs corpus ingests).
 *
 * Copy is stored as Paraglide message-function references (`LabelFn`, the `nav.ts`
 * convention) so consumers resolve the current locale at render time.
 *
 * A card is a concrete workflow PAGE, not a registry record. The pattern records a page applies are
 * declared once, server-side, in `#lib/server/workflows/pattern-references.ts`.
 */
import type { LabelFn } from '#lib/nav/types.ts';
import * as m from '#lib/paraglide/messages.js';

/** The hub's sections, in display order. New kinds of work (3D, …) add an id here. */
export type WorkflowCategoryId = 'office';

export interface WorkflowCategory {
	id: WorkflowCategoryId;
	label: LabelFn;
	description: LabelFn;
}

export const workflowCategories: WorkflowCategory[] = [
	{ id: 'office', label: m.workflow_category_office, description: m.workflow_category_office_description },
];

export interface WorkflowCard {
	/** URL key under `/workflows/` and the tutorial's file name. */
	slug: string;
	category: WorkflowCategoryId;
	icon: string;
	title: LabelFn;
	description: LabelFn;
	/**
	 * Words a reader searches with that the title does not carry: product names, which stay
	 * the same in every locale. The tutorials are tool-neutral; these only help find them.
	 */
	keywords: readonly string[];
}

export const workflows: WorkflowCard[] = [
	{
		slug: 'ai-project-folder',
		category: 'office',
		icon: 'i-lucide-folder-tree',
		title: m.workflow_ai_project_folder_title,
		description: m.workflow_ai_project_folder_description,
		keywords: ['Office', 'project', 'Excel', 'PowerPoint', 'Copilot', 'ChatGPT', 'README'],
	},
	{
		slug: 'excel-with-ai',
		category: 'office',
		icon: 'i-lucide-sheet',
		title: m.workflow_excel_with_ai_title,
		description: m.workflow_excel_with_ai_description,
		keywords: ['Office', 'Excel', 'spreadsheet', 'xlsx', 'Python'],
	},
	{
		slug: 'powerpoint-with-ai',
		category: 'office',
		icon: 'i-lucide-presentation',
		title: m.workflow_powerpoint_with_ai_title,
		description: m.workflow_powerpoint_with_ai_description,
		keywords: ['Office', 'PowerPoint', 'slides', 'deck', 'pptx'],
	},
	{
		slug: 'animated-explanations',
		category: 'office',
		icon: 'i-lucide-clapperboard',
		title: m.workflow_animated_explanations_title,
		description: m.workflow_animated_explanations_description,
		keywords: ['Office', 'Copilot', 'animation', 'SVG', 'CSS', 'Three.js', '3D', 'video', 'PowerPoint'],
	},
];

export function workflowHref(card: WorkflowCard): `/workflows/${string}` {
	return `/workflows/${card.slug}`;
}

export function findWorkflow(slug: string): WorkflowCard | undefined {
	return workflows.find((card) => card.slug === slug);
}

/** Categories in hub order, each with its workflows; empty categories are left out. */
export function groupWorkflowsByCategory(): { category: WorkflowCategory; cards: WorkflowCard[] }[] {
	return workflowCategories
		.map((category) => ({ category, cards: workflows.filter((card) => card.category === category.id) }))
		.filter((group) => group.cards.length > 0);
}
