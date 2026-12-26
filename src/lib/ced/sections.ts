/**
 * The sections of the Cost-Efficient Design page (`/cost-efficiency`) and the perspectives that hold them: the
 * page's tabs, anchors and headings read from these two lists, so they cannot drift. Order = display
 * order. A section keeps its anchor when it moves into a perspective, so an address like `/cost-efficiency#lab`
 * still opens what it named: the perspective that holds it. The main navigation links the page alone,
 * like the Ontology, and keeps these labels out of the shell every page loads. The page's server load
 * resolves the titles in the build, so no script carries them.
 */
import * as m from '#lib/paraglide/messages.js';

export type CedSectionId =
	| 'purpose'
	| 'discipline'
	| 'complexity'
	| 'lab'
	| 'movement'
	| 'amplification'
	| 'limits'
	| 'safety'
	| 'entitlement'
	| 'budgets'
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
	{ id: 'movement', title: m.ced_section_movement },
	{ id: 'amplification', title: m.ced_section_amplification },
	{ id: 'limits', title: m.ced_section_limits },
	{ id: 'safety', title: m.ced_section_safety },
	{ id: 'entitlement', title: m.ced_section_entitlement },
	{ id: 'budgets', title: m.ced_section_budgets },
	{ id: 'patterns', title: m.ced_section_patterns },
	{ id: 'guidance', title: m.ced_section_guidance },
];

export type CedPerspectiveId = 'overview' | 'flow' | 'exposure' | 'tradeoffs' | 'contracts' | 'evidence';

/**
 * One way of looking at the discipline: a tab of the page, addressed by its fragment (`/cost-efficiency#flow`),
 * never by a query, so the six are one file and no address is rendered per request. The first is
 * the default. `sections` are the earlier sections it holds, by their anchors.
 */
export interface CedPerspective {
	id: CedPerspectiveId;
	title: typeof m.ced_section_purpose;
	/** The question the perspective answers, shown under the tabs like the Atlas's. */
	question: typeof m.ced_section_purpose;
	icon: string;
	sections: readonly CedSectionId[];
}

export const CED_PERSPECTIVES: readonly CedPerspective[] = [
	{
		id: 'overview',
		title: m.ced_tab_overview,
		question: m.ced_tab_overview_question,
		icon: 'i-lucide-refresh-cw',
		sections: ['purpose', 'discipline'],
	},
	{ id: 'flow', title: m.ced_tab_flow, question: m.ced_tab_flow_question, icon: 'i-lucide-workflow', sections: [] },
	{
		id: 'exposure',
		title: m.ced_tab_exposure,
		question: m.ced_tab_exposure_question,
		icon: 'i-lucide-triangle-alert',
		sections: ['complexity', 'amplification'],
	},
	{
		id: 'tradeoffs',
		title: m.ced_tab_tradeoffs,
		question: m.ced_tab_tradeoffs_question,
		icon: 'i-lucide-scale',
		sections: ['lab', 'movement'],
	},
	{
		id: 'contracts',
		title: m.ced_tab_contracts,
		question: m.ced_tab_contracts_question,
		icon: 'i-lucide-shield-check',
		sections: ['limits', 'safety', 'entitlement', 'budgets'],
	},
	{
		id: 'evidence',
		title: m.ced_tab_evidence,
		question: m.ced_tab_evidence_question,
		icon: 'i-lucide-bar-chart-3',
		sections: [],
	},
];
