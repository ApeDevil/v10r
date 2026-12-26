import type { Component } from 'svelte';
import { render } from 'svelte/server';
import type { Locale } from '#lib/i18n/index.ts';
import type { DisciplineHref } from '#lib/nav/disciplines.ts';
import * as m from '#lib/paraglide/messages.js';
import DisciplineLead from './DisciplineLead.svelte';

type Words = (inputs: Record<string, never>, options: { locale: Locale }) => string;

export interface WalkStep {
	title: string;
	line: string;
	href: string;
}

export interface DisciplineSlots {
	summary: string;
	lead: string;
}

type LeadDiscipline = Exclude<DisciplineHref, '/ontology'>;

const SUMMARY: Record<LeadDiscipline, Words> = {
	'/code-garden': m.home_discipline_code_garden_why,
	'/cost-efficiency': m.home_discipline_ced_why,
	'/scalability': m.home_discipline_scalability_why,
	'/assurance': m.home_discipline_assurance_why,
};

const LONG_NAME: Record<LeadDiscipline, Words> = {
	'/code-garden': m.garden_title,
	'/cost-efficiency': m.ced_title,
	'/scalability': m.scale_title,
	'/assurance': m.assurance_title,
};

const WALK: Record<LeadDiscipline, ReadonlyArray<{ title: Words; line: Words; href: string }>> = {
	'/code-garden': [
		{ title: m.garden_walk_intention, line: m.garden_walk_intention_line, href: '#knowledge' },
		{ title: m.garden_walk_growth, line: m.garden_walk_growth_line, href: '#cultivation' },
		{ title: m.garden_walk_gates, line: m.garden_walk_gates_line, href: '#health' },
	],
	'/cost-efficiency': [
		{ title: m.ced_walk_demand, line: m.ced_walk_demand_line, href: '#flow' },
		{ title: m.ced_walk_amplification, line: m.ced_walk_amplification_line, href: '#exposure' },
		{ title: m.ced_walk_resources, line: m.ced_walk_resources_line, href: '#tradeoffs' },
		{ title: m.ced_walk_limit, line: m.ced_walk_limit_line, href: '#contracts' },
	],
	'/scalability': [
		{ title: m.scale_walk_demand, line: m.scale_walk_demand_line, href: '#demand' },
		{ title: m.scale_walk_limit, line: m.scale_walk_limit_line, href: '#capacity' },
		{ title: m.scale_walk_step, line: m.scale_walk_step_line, href: '#evolution' },
		{ title: m.scale_walk_back, line: m.scale_walk_back_line, href: '#economics' },
	],
	'/assurance': [
		{ title: m.assurance_walk_claim, line: m.assurance_walk_claim_line, href: '#invariant' },
		{ title: m.assurance_walk_check, line: m.assurance_walk_check_line, href: '#v-model' },
		{ title: m.assurance_walk_risk, line: m.assurance_walk_risk_line, href: '#risk' },
		{ title: m.assurance_walk_open, line: m.assurance_walk_open_line, href: '#evidence' },
	],
};

const HYDRATION_MARKS = /<!--(?:\[-?\d*|\]|)-->/g;

export const withoutHydrationMarks = (html: string) => html.replace(HYDRATION_MARKS, '');

export function disciplineSlots<Drawing extends Record<string, unknown>>(
	discipline: LeadDiscipline,
	locale: Locale,
	lead: {
		Picture: Component<Drawing>;
		drawing: Drawing;
		credoLabel: string;
		credo: string;
		background?: string;
	},
): DisciplineSlots {
	const { Picture, drawing, ...caption } = lead;
	const { body } = render(DisciplineLead, {
		props: {
			discipline,
			picture: render(Picture as Component, { props: drawing }).body,
			...caption,
			walkLabel: m.nav_discipline_walk_aria({}, { locale }),
			steps: WALK[discipline].map(({ title, line, href }) => ({
				title: title({}, { locale }),
				line: line({}, { locale }),
				href,
			})),
			deeper: m.nav_discipline_deeper({}, { locale }),
		},
	});
	const summary = m.nav_discipline_summary(
		{ name: LONG_NAME[discipline]({}, { locale }), summary: SUMMARY[discipline]({}, { locale }) },
		{ locale },
	);
	return { summary, lead: withoutHydrationMarks(body) };
}
