import { error } from '@sveltejs/kit';
import { render } from 'svelte/server';
import { AMPLIFICATION_BACKING } from '#lib/ced/amplification.ts';
import prices from '#lib/ced/prices.json' with { type: 'json' };
import { costDiscipline } from '#lib/server/docs/cost-discipline.ts';
import FitAtScale from './_components/FitAtScale.svelte';
import { costAtScale } from './cost-at-scale.ts';
import { fitAtScale } from './fit-at-scale.ts';

// A file like every public page: the cost section is computed here in the build from the decision
// catalogue, the Cost-Efficient Design engine and its dated price list, and the fit section is drawn
// here from the scale model; no query, cookie or database.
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
		fitAtScale: render(FitAtScale, { props: { fit: fitAtScale(prices, locals.locale) } }).body,
	};
};
