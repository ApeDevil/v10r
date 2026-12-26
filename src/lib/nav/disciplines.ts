import * as m from '#lib/paraglide/messages.js';
import type { NavChild } from './types';

/** The published main pages the Foundation page presents as engineering disciplines, in navigation order. */
export const DISCIPLINE_HREFS = [
	'/ontology',
	'/code-garden',
	'/cost-efficiency',
	'/scalability',
	'/assurance',
] as const;
export type DisciplineHref = (typeof DISCIPLINE_HREFS)[number];

const DISCIPLINE_ENTRIES: Record<DisciplineHref, Omit<NavChild, 'href'> & { icon: string }> = {
	'/ontology': {
		label: m.nav_ontology,
		icon: 'i-lucide-layers',
		keywords: ['Atlas', 'Pattern Explorer', 'graph'],
	},
	'/code-garden': { label: m.nav_code_garden, icon: 'i-lucide-sprout' },
	'/cost-efficiency': { label: m.nav_ced, icon: 'i-lucide-coins', keywords: ['CED', 'FinOps'] },
	'/scalability': { label: m.nav_scalability, icon: 'i-lucide-expand' },
	'/assurance': { label: m.nav_assurance, icon: 'i-lucide-shield-check' },
};

export const disciplines = DISCIPLINE_HREFS.map((href) => ({ href, ...DISCIPLINE_ENTRIES[href] }));
