import { error } from '@sveltejs/kit';
import { AMPLIFICATION_BACKING } from '#lib/ced/amplification.ts';
import prices from '#lib/ced/prices.json' with { type: 'json' };
import { costDiscipline } from '#lib/server/docs/cost-discipline.ts';
import { costAtScale } from './cost-at-scale.ts';

// A file like every public page: the cost section is computed here in the build from the decision
// catalogue, the Cost-Efficient Design engine and its dated price list; no query, cookie or database.
export const load = ({ locals }) => {
	const discipline = costDiscipline();
	const heldBy = (id: keyof typeof AMPLIFICATION_BACKING) => {
		const name = AMPLIFICATION_BACKING[id].contract;
		if (!name) return null;
		const contract = discipline.contracts.find((row) => row.where.includes(name));
		if (!contract) error(500, `The contract table no longer declares ${name}`);
		return contract.where;
	};
	return {
		costAtScale: costAtScale(
			prices,
			locals.locale,
			discipline.growth.map((row) => row.growth),
			heldBy,
		),
	};
};
