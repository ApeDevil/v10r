import type { LexiconRegistryView } from '#patterns/lexicon.ts';
import type { LexicalResolution } from '#patterns/lexicon-resolver.ts';

export type LexiconCopyKey =
	| 'lede'
	| 'field_label'
	| 'field_placeholder'
	| 'field_hint'
	| 'context_label'
	| 'context_none'
	| 'context_hint'
	| 'loading'
	| 'load_failed'
	| 'try_heading'
	| 'examples_heading'
	| 'examples_intro'
	| 'status_resolved'
	| 'status_ambiguous'
	| 'status_insufficient'
	| 'status_unmatched'
	| 'status_refused'
	| 'note_resolved'
	| 'note_ambiguous'
	| 'note_insufficient'
	| 'note_unmatched'
	| 'note_refused_characters'
	| 'note_refused_tokens'
	| 'outcome_exact'
	| 'outcome_resolved'
	| 'outcome_ambiguous'
	| 'outcome_contextual'
	| 'kind_identifier'
	| 'kind_preferred'
	| 'kind_equivalent'
	| 'kind_hidden'
	| 'kind_narrower'
	| 'kind_broader'
	| 'kind_related'
	| 'kind_technology'
	| 'target_record'
	| 'target_capability'
	| 'target_need'
	| 'target_technology'
	| 'lang_en'
	| 'lang_de'
	| 'lang_ru'
	| 'origin_synonyms'
	| 'origin_lexicon'
	| 'origin_title'
	| 'origin_capability'
	| 'origin_need'
	| 'origin_technology'
	| 'origin_id'
	| 'negated'
	| 'declared'
	| 'evidence'
	| 'evidence_form'
	| 'evidence_steps'
	| 'evidence_steps_none'
	| 'evidence_position'
	| 'evidence_label'
	| 'evidence_source'
	| 'evidence_support'
	| 'evidence_refers'
	| 'omitted'
	| 'request_context'
	| 'legend_heading'
	| 'legend_names'
	| 'legend_near'
	| 'legend_negated'
	| 'legend_not_ontology'
	| 'legend_atlas';

export type LexiconCopy = Record<LexiconCopyKey, string>;

export interface LexiconExample {
	request: string;
	note: string;
	reading: LexicalResolution;
}

export interface LexiconShowcaseProps {
	copy: LexiconCopy;
	examples: LexiconExample[];
	contexts: { value: string; label: string }[];
	names: Record<string, string>;
	registry: LexiconRegistryView;
	maxInputChars: number;
}
