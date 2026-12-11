import { error } from '@sveltejs/kit';
import type { Component } from 'svelte';
import { render } from 'svelte/server';
import { AMPLIFICATION_BACKING } from '#lib/ced/amplification.ts';
import prices from '#lib/ced/prices.json' with { type: 'json' };
import { costDiscipline } from '#lib/server/docs/cost-discipline.ts';
import { narrateHtml, narrationTemplateHtml } from '#lib/server/narration/index.ts';
import CostAtScale from './_components/CostAtScale.svelte';
import EvidenceLabs from './_components/EvidenceLabs.svelte';
import FitAtScale from './_components/FitAtScale.svelte';
import Principles from './_components/Principles.svelte';
import { costAtScale } from './cost-at-scale.ts';
import { fitAtScale } from './fit-at-scale.ts';
import { labsCopy, principlesCopy } from './overview-copy.ts';

// A file like every public page: the overview's sections are drawn here in the build from the
// decision catalogue, the Cost-Efficient Design engine and its dated price list, the scale model and
// the evidence labs; no query, cookie or database. Read aloud decides from the drawn text itself
// (`#lib/server/narration/`): a substantial section gets a control beside its heading, and the page
// places the one template.
export const load = ({ locals }) => {
	const locale = locals.locale;
	const discipline = costDiscipline();
	const heldBy = (id: keyof typeof AMPLIFICATION_BACKING) => {
		const name = AMPLIFICATION_BACKING[id].contract;
		if (!name) return null;
		const contract = discipline.contracts.find((row) => row.where.includes(name));
		if (!contract) error(500, `The contract table no longer declares ${name}`);
		return contract.where;
	};
	const drawn = <Props extends Record<string, unknown>>(component: Component<Props>, props: Props) =>
		narrateHtml(render(component, { props }).body, { lang: locale, template: false }).html;
	return {
		principles: drawn(Principles, { copy: principlesCopy(locale) }),
		costAtScale: drawn(CostAtScale, {
			cost: costAtScale(
				prices,
				locale,
				discipline.growth.map((row) => row.growth),
				heldBy,
			),
		}),
		fitAtScale: drawn(FitAtScale, { fit: fitAtScale(prices, locale) }),
		labs: drawn(EvidenceLabs, { copy: labsCopy(locale), locale }),
		narrationTemplate: narrationTemplateHtml(locale),
	};
};
