import * as m from '#lib/paraglide/messages.js';

export type AssurancePerspectiveId = 'distinctions' | 'evidence' | 'invariant' | 'risk' | 'formal';

export interface AssurancePerspective {
	id: AssurancePerspectiveId;
	title: typeof m.assurance_tab_distinctions;
	/** The question the perspective answers, shown under the tabs. */
	question: typeof m.assurance_tab_distinctions;
	icon: string;
}

export const ASSURANCE_PERSPECTIVES: readonly AssurancePerspective[] = [
	{
		id: 'distinctions',
		title: m.assurance_tab_distinctions,
		question: m.assurance_tab_distinctions_question,
		icon: 'i-lucide-scale',
	},
	{
		id: 'evidence',
		title: m.assurance_tab_evidence,
		question: m.assurance_tab_evidence_question,
		icon: 'i-lucide-list-checks',
	},
	{
		id: 'invariant',
		title: m.assurance_tab_invariant,
		question: m.assurance_tab_invariant_question,
		icon: 'i-lucide-microscope',
	},
	{ id: 'risk', title: m.assurance_tab_risk, question: m.assurance_tab_risk_question, icon: 'i-lucide-gauge' },
	{
		id: 'formal',
		title: m.assurance_tab_formal,
		question: m.assurance_tab_formal_question,
		icon: 'i-lucide-pencil-ruler',
	},
];
