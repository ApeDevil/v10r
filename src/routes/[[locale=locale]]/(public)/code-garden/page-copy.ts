/**
 * The words of the `/code-garden` page, resolved in the build for the locale being written. Only
 * `+page.server.ts` imports this, so the page's words travel in its file's data, once, in one
 * language, instead of in its script in all three (the same placement `/ced` uses). Components
 * import only the type.
 */
import type { Locale } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';

const WORDS = {
	title: m.garden_title,
	leadIntention: m.garden_lead_intention,
	leadGrowth: m.garden_lead_growth,
	leadGates: m.garden_lead_gates,
	credoLabel: m.garden_credo_label,
	tabsAria: m.garden_tabs_aria,
	tabsNote: m.garden_tabs_note,
	englishNote: m.garden_english_note,
	openDoctrine: m.garden_open_doctrine,
	ontology: m.nav_ontology,
	garden: m.nav_code_garden,
	ced: m.nav_ced,
	here: m.garden_here,
	disciplinesHeading: m.garden_disciplines_heading,
	disciplineOntology: m.garden_discipline_ontology,
	disciplineGarden: m.garden_discipline_garden,
	disciplineCed: m.garden_discipline_ced,
	facetsHeading: m.garden_facets_heading,
	levelsHeading: m.garden_levels_heading,
	graphHeading: m.garden_graph_heading,
	graphAria: m.garden_graph_aria,
	graphChecked: m.garden_graph_checked,
	knowledgeHeading: m.garden_knowledge_heading,
	livesIn: m.garden_lives_in,
	exception: m.garden_exception,
	checksHeading: m.garden_checks_heading,
	adding: m.garden_adding,
	ask: m.garden_ask,
	owner: m.garden_owner,
	expressionIntro: m.garden_expression_intro,
	before: m.garden_before,
	after: m.garden_after,
	what: m.garden_what,
	how: m.garden_how,
	why: m.garden_why,
	expected: m.garden_expected,
	antiPatternsHeading: m.garden_antipatterns_heading,
	instead: m.garden_instead,
	cycleHeading: m.garden_cycle_heading,
	cycleAria: m.garden_cycle_aria,
	cycleReturn: m.garden_cycle_return,
	doneWhen: m.garden_done_when,
	signalsHeading: m.garden_signals_heading,
	lookAt: m.garden_look_at,
	heldBy: m.garden_held_by,
	gatesHeading: m.garden_gates_heading,
	failsWhen: m.garden_fails_when,
	readInBuild: m.garden_read_in_build,
	retentionRules: m.garden_retention_rules,
	gatesNamed: m.garden_gates_named,
	reported: m.garden_reported,
	tagGate: m.garden_tag_gate,
	tagReview: m.garden_tag_review,
	tagIllustrative: m.garden_tag_illustrative,
	tagRepository: m.garden_tag_repository,
	furtherHeading: m.garden_further_heading,
};

export type GardenCopy = { [K in keyof typeof WORDS]: string };

type Message = (inputs: Record<string, never>, options: { locale: Locale }) => string;

export function gardenCopy(locale: Locale): GardenCopy {
	const words: Readonly<Record<string, Message>> = WORDS;
	return Object.fromEntries(
		Object.entries(words).map(([key, message]) => [key, message({}, { locale })]),
	) as GardenCopy;
}
