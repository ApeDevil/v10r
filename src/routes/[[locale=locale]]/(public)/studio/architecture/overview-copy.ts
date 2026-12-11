/** The overview's own words for the sections drawn in the build (`+page.server.ts`), in one locale. */
import type { Locale } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';

const PRINCIPLES = [
	m.studio_principle_explainable,
	m.studio_principle_alternatives,
	m.studio_principle_unknown,
	m.studio_principle_constraints,
	m.studio_principle_evidence,
	m.studio_principle_guarantees,
	m.studio_principle_simple,
	m.studio_principle_patterns,
	m.studio_principle_independent,
	m.studio_principle_reproducible,
];

export function principlesCopy(locale: Locale) {
	const options = { locale };
	return {
		title: m.studio_overview_principles_title({}, options),
		lead: m.studio_overview_principles_lead({}, options),
		rules: PRINCIPLES.map((principle) => principle({}, options)),
	};
}

export function labsCopy(locale: Locale) {
	const options = { locale };
	return {
		title: m.studio_overview_labs_title({}, options),
		lead: m.studio_overview_labs_lead({}, options),
		missing: m.studio_lab_missing({}, options),
		accountsFor: m.studio_lab_accounts_for({}, options),
		limitations: m.studio_evidence_limitations({}, options),
	};
}

export type PrinciplesCopy = ReturnType<typeof principlesCopy>;
export type LabsCopy = ReturnType<typeof labsCopy>;
