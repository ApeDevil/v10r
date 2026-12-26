import type { Locale } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { buildCatalog, patternAreas, spreadOut } from '#lib/server/patterns/index.ts';

type Words = (inputs: Record<string, never>, options: { locale: Locale }) => string;

const AREA_LABEL: Readonly<Record<string, Words>> = {
	foundations: m.docs_pattern_finder_group_foundations,
	data: m.docs_pattern_finder_group_data,
	'identity-safety': m.docs_pattern_finder_group_identity_safety,
	intelligence: m.docs_pattern_finder_group_intelligence,
	features: m.docs_pattern_finder_group_features,
	velocity: m.docs_pattern_finder_group_velocity,
	integrity: m.docs_pattern_finder_group_integrity,
};

function finderCopy(locale: Locale, count: number) {
	const opts = { locale };
	return {
		title: m.docs_section_pattern_library_title({}, opts),
		home: m.nav_home({}, opts),
		docs: m.nav_docs({}, opts),
		lead: m.docs_pattern_finder_lead({ count }, opts),
		searchLabel: m.docs_pattern_finder_search_label({}, opts),
		searchExample: m.docs_pattern_finder_search_example({}, opts),
		area: m.docs_pattern_finder_area({}, opts),
		live: m.docs_pattern_finder_live({}, opts),
		maturity: m.docs_pattern_finder_maturity({}, opts),
		clear: m.docs_pattern_finder_clear({}, opts),
		none: m.docs_pattern_finder_none({}, opts),
		seeLive: m.docs_pattern_finder_see_live({}, opts),
		use: m.docs_pattern_finder_use({}, opts),
		english: locale === 'en' ? null : m.docs_pattern_finder_english({}, opts),
		atlas: m.docs_pattern_finder_atlas({}, opts),
		legend: m.docs_pattern_maturity_legend({}, opts),
		maturities: [
			{
				id: 'planned',
				name: m.docs_pattern_maturity_planned({}, opts),
				means: m.docs_pattern_maturity_planned_means({}, opts),
			},
			{
				id: 'implemented',
				name: m.docs_pattern_maturity_implemented({}, opts),
				means: m.docs_pattern_maturity_implemented_means({}, opts),
			},
			{
				id: 'demonstrated',
				name: m.docs_pattern_maturity_demonstrated({}, opts),
				means: m.docs_pattern_maturity_demonstrated_means({}, opts),
			},
			{
				id: 'proven',
				name: m.docs_pattern_maturity_proven({}, opts),
				means: m.docs_pattern_maturity_proven_means({}, opts),
			},
		],
	};
}

const FIRST_CARDS = 6;

export const load = ({ locals: { locale } }) => {
	const catalog = buildCatalog();
	const areas = patternAreas(catalog, locale).map(({ id, cards }) => {
		const first = spreadOut(cards).slice(0, FIRST_CARDS);
		return {
			id,
			label: AREA_LABEL[id]({}, { locale }),
			first,
			rest: cards.filter((card) => !first.includes(card)),
			more: m.docs_pattern_finder_more({ count: cards.length - first.length }, { locale }),
		};
	});
	return {
		title: `${m.docs_section_pattern_library_title({}, { locale })} — Docs`,
		copy: finderCopy(locale, catalog.counts.total),
		areas,
	};
};
