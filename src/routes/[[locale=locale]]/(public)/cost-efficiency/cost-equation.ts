import type { Locale } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
import type { CostDiscipline } from '#lib/server/docs/cost-discipline.ts';

type Words = (inputs: Record<string, never>, options: { locale: Locale }) => string;

interface Asked {
	position: number;
	ask: string;
}

export interface CostEquationView {
	cost: string;
	given: string;
	note: string;
	terms: Array<{ id: string; name: string; questions: Asked[] }>;
	proof: Asked;
}

const TERMS: ReadonlyArray<{ id: string; name: Words; worksOn: Record<string, Words> }> = [
	{ id: 'demand', name: m.ced_lead_demand, worksOn: {} },
	{
		id: 'amplification',
		name: m.ced_lead_amplification,
		worksOn: {
			Elimination: m.ced_lead_elimination,
			Reuse: m.ced_lead_reuse,
			Containment: m.ced_lead_containment,
			Degradation: m.ced_lead_degradation,
		},
	},
	{
		id: 'resources',
		name: m.ced_lead_resources,
		worksOn: { Placement: m.ced_lead_placement, Reduction: m.ced_lead_reduction },
	},
	{ id: 'price', name: m.ced_lead_price, worksOn: {} },
];

const PROOF = 'Verification';

export function costEquation(discipline: CostDiscipline, locale: Locale): CostEquationView {
	const asked = discipline.steps.flatMap((step) => step.questions);
	const position = (name: string) => {
		const found = asked.find((question) => question.name === name);
		if (!found) throw new Error(`The cost equation places "${name}", which is no longer one of the seven questions`);
		return found.position;
	};
	const terms = TERMS.map((term) => ({
		id: term.id,
		name: term.name({}, { locale }),
		questions: Object.entries(term.worksOn).map(([name, ask]) => ({
			position: position(name),
			ask: ask({}, { locale }),
		})),
	}));
	const placed = terms.flatMap((term) => term.questions).length + 1;
	if (placed !== asked.length) throw new Error(`The cost equation places ${placed} of ${asked.length} questions`);
	return {
		cost: m.ced_lead_cost({}, { locale }),
		given: m.ced_lead_given({}, { locale }),
		note: m.ced_ov_model_note({}, { locale }),
		terms,
		proof: { position: position(PROOF), ask: m.ced_lead_verification({}, { locale }) },
	};
}
