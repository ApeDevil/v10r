import type { Locale } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';

const WORDS = {
	title: m.assurance_title,
	description: m.assurance_description,
	credoLabel: m.assurance_credo_label,
	tabsAria: m.assurance_tabs_aria,
	tabsNote: m.assurance_tabs_note,
	englishNote: m.assurance_english_note,
	openDoctrine: m.assurance_open_doctrine,
	furtherHeading: m.assurance_further_heading,
	whatHeading: m.assurance_what_heading,
	termsHeading: m.assurance_terms_heading,
	limitsHeading: m.assurance_limits_heading,
	term: m.assurance_term,
	question: m.assurance_question,
	answeredBy: m.assurance_answered_by,
	doesNotShow: m.assurance_does_not_show,
	evidenceHeading: m.assurance_evidence_heading,
	evidence: m.assurance_evidence,
	heldBy: m.assurance_held_by,
	covers: m.assurance_covers,
	leavesOpen: m.assurance_leaves_open,
	verification: m.assurance_kind_verification,
	validation: m.assurance_kind_validation,
	both: m.assurance_kind_both,
	maturityHeading: m.assurance_maturity_heading,
	recordsHeading: m.assurance_records_heading,
	recordsNote: m.assurance_records_note,
	invariantHeading: m.assurance_invariant_heading,
	invariantPlate: m.assurance_invariant_plate,
	says: m.assurance_says,
	riskHeading: m.assurance_risk_heading,
	factorsHeading: m.assurance_factors_heading,
	factor: m.assurance_factor,
	raisesWhen: m.assurance_raises_when,
	examplesHeading: m.assurance_examples_heading,
	change: m.assurance_change,
	reading: m.assurance_reading,
	sufficient: m.assurance_sufficient,
	ladderHeading: m.assurance_ladder_heading,
	adds: m.assurance_adds,
	earnsWhen: m.assurance_earns_when,
	guideHeading: m.assurance_guide_heading,
	residualHeading: m.assurance_residual_heading,
	bypassHeading: m.assurance_bypass_heading,
	formalHeading: m.assurance_formal_heading,
	partsHeading: m.assurance_parts_heading,
	part: m.assurance_part,
	partIs: m.assurance_part_is,
	goesWrong: m.assurance_goes_wrong,
	earnsHeading: m.assurance_earns_heading,
	notHeading: m.assurance_not_heading,
	alternativesHeading: m.assurance_alternatives_heading,
	approach: m.assurance_approach,
	preferWhen: m.assurance_prefer_when,
	stepsHeading: m.assurance_steps_heading,
	leanHeading: m.assurance_lean_heading,
};

export type AssuranceCopy = { [K in keyof typeof WORDS]: string };

type Message = (inputs: Record<string, never>, options: { locale: Locale }) => string;

export function assuranceCopy(locale: Locale): AssuranceCopy {
	const words: Readonly<Record<string, Message>> = WORDS;
	return Object.fromEntries(
		Object.entries(words).map(([key, message]) => [key, message({}, { locale })]),
	) as AssuranceCopy;
}
