import type { Locale } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { REGISTRY } from '#lib/server/patterns/index.ts';
import { conceptKey, conceptNames, lexiconReader } from '#lib/showcases/lexicon/lexicon-reader.ts';
import type { LexiconCopyKey, LexiconShowcaseProps } from '#lib/showcases/lexicon/lexicon-showcase.ts';
import lexiconJson from '#patterns/lexicon.json';
import type { Lexicon } from '#patterns/lexicon.ts';
import { RESOLUTION_BOUNDS } from '#patterns/lexicon-resolver.ts';
import { lexiconRegistryView } from './lexicon-registry-view.ts';

type Message = (inputs: Record<string, never>, options: { locale: Locale }) => string;

const COPY = {
	lede: m.showcase_lexicon_lede,
	field_label: m.showcase_lexicon_field_label,
	field_placeholder: m.showcase_lexicon_field_placeholder,
	field_hint: (_, options) => m.showcase_lexicon_field_hint({ max: String(RESOLUTION_BOUNDS.maxInputChars) }, options),
	context_label: m.showcase_lexicon_context_label,
	context_none: m.showcase_lexicon_context_none,
	context_hint: m.showcase_lexicon_context_hint,
	loading: m.showcase_lexicon_loading,
	load_failed: m.showcase_lexicon_load_failed,
	try_heading: m.showcase_lexicon_try_heading,
	examples_heading: m.showcase_lexicon_examples_heading,
	examples_intro: m.showcase_lexicon_examples_intro,
	status_resolved: m.showcase_lexicon_status_resolved,
	status_ambiguous: m.showcase_lexicon_status_ambiguous,
	status_insufficient: m.showcase_lexicon_status_insufficient,
	status_unmatched: m.showcase_lexicon_status_unmatched,
	status_refused: m.showcase_lexicon_status_refused,
	note_resolved: m.showcase_lexicon_note_resolved,
	note_ambiguous: m.showcase_lexicon_note_ambiguous,
	note_insufficient: m.showcase_lexicon_note_insufficient,
	note_unmatched: m.showcase_lexicon_note_unmatched,
	note_refused_characters: (_, options) =>
		m.showcase_lexicon_note_refused_characters({ limit: String(RESOLUTION_BOUNDS.maxInputChars) }, options),
	note_refused_tokens: (_, options) =>
		m.showcase_lexicon_note_refused_tokens({ limit: String(RESOLUTION_BOUNDS.maxTokens) }, options),
	outcome_exact: m.showcase_lexicon_outcome_exact,
	outcome_resolved: m.showcase_lexicon_outcome_resolved,
	outcome_ambiguous: m.showcase_lexicon_outcome_ambiguous,
	outcome_contextual: m.showcase_lexicon_outcome_contextual,
	kind_identifier: m.showcase_lexicon_kind_identifier,
	kind_preferred: m.showcase_lexicon_kind_preferred,
	kind_equivalent: m.showcase_lexicon_kind_equivalent,
	kind_hidden: m.showcase_lexicon_kind_hidden,
	kind_narrower: m.showcase_lexicon_kind_narrower,
	kind_broader: m.showcase_lexicon_kind_broader,
	kind_related: m.showcase_lexicon_kind_related,
	kind_technology: m.showcase_lexicon_kind_technology,
	target_record: m.showcase_lexicon_target_record,
	target_capability: m.showcase_lexicon_target_capability,
	target_need: m.showcase_lexicon_target_need,
	target_technology: m.showcase_lexicon_target_technology,
	lang_en: m.showcase_lexicon_lang_en,
	lang_de: m.showcase_lexicon_lang_de,
	lang_ru: m.showcase_lexicon_lang_ru,
	origin_synonyms: m.showcase_lexicon_origin_synonyms,
	origin_lexicon: m.showcase_lexicon_origin_lexicon,
	origin_title: m.showcase_lexicon_origin_title,
	origin_capability: m.showcase_lexicon_origin_capability,
	origin_need: m.showcase_lexicon_origin_need,
	origin_technology: m.showcase_lexicon_origin_technology,
	origin_id: m.showcase_lexicon_origin_id,
	negated: m.showcase_lexicon_negated,
	declared: m.showcase_lexicon_declared,
	evidence: m.showcase_lexicon_evidence,
	evidence_form: m.showcase_lexicon_evidence_form,
	evidence_steps: m.showcase_lexicon_evidence_steps,
	evidence_steps_none: m.showcase_lexicon_evidence_steps_none,
	evidence_position: m.showcase_lexicon_evidence_position,
	evidence_label: m.showcase_lexicon_evidence_label,
	evidence_source: m.showcase_lexicon_evidence_source,
	evidence_support: m.showcase_lexicon_evidence_support,
	evidence_refers: m.showcase_lexicon_evidence_refers,
	omitted: (_, options) => m.showcase_lexicon_omitted({ count: '{count}' }, options),
	request_context: m.showcase_lexicon_request_context,
	legend_heading: m.showcase_lexicon_legend_heading,
	legend_names: m.showcase_lexicon_legend_names,
	legend_near: m.showcase_lexicon_legend_near,
	legend_negated: m.showcase_lexicon_legend_negated,
	legend_not_ontology: m.showcase_lexicon_legend_not_ontology,
	legend_atlas: m.showcase_lexicon_legend_atlas,
} satisfies Record<LexiconCopyKey, Message>;

export const LEXICON_EXAMPLES = [
	{ request: 'throttle login attempts', note: m.showcase_lexicon_example_resolved },
	{ request: 'Ratenbegrenzung für die Anmeldung', note: m.showcase_lexicon_example_german },
	{ request: 'перевод интерфейса', note: m.showcase_lexicon_example_russian },
	{ request: 'object storage for uploads', note: m.showcase_lexicon_example_ambiguous },
	{ request: 'S3 bucket', note: m.showcase_lexicon_example_contextual },
	{ request: 'sign in without throttling', note: m.showcase_lexicon_example_negated },
	{ request: 'rate-limiting', note: m.showcase_lexicon_example_identifier },
	{ request: 'quantum banana', note: m.showcase_lexicon_example_unknown },
] as const satisfies readonly { request: string; note: Message }[];

export function lexiconShowcase(locale: Locale): LexiconShowcaseProps {
	const lexicon = lexiconJson as unknown as Lexicon;
	const registry = lexiconRegistryView(lexicon);
	const read = lexiconReader(lexicon, registry);
	const allNames = conceptNames(registry);
	const examples = LEXICON_EXAMPLES.map((example) => ({
		request: example.request,
		note: example.note({}, { locale }),
		reading: read(example.request, []),
	}));
	const shown = new Set(
		examples.flatMap(({ reading }) =>
			'spans' in reading
				? reading.spans.flatMap((span) =>
						span.candidates.flatMap((candidate) =>
							[candidate.target, candidate.refers].filter((target) => target !== undefined).map(conceptKey),
						),
					)
				: [],
		),
	);
	return {
		copy: Object.fromEntries(
			Object.entries(COPY).map(([key, message]) => [key, (message as Message)({}, { locale })]),
		) as LexiconShowcaseProps['copy'],
		examples,
		contexts: REGISTRY.categories.map((category) => ({ value: category.id, label: category.title })),
		names: Object.fromEntries(Object.entries(allNames).filter(([key]) => shown.has(key))),
		registry,
		maxInputChars: RESOLUTION_BOUNDS.maxInputChars,
	};
}
