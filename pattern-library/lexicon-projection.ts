import {
	type LabelKind,
	type Lexicon,
	type LexiconEntry,
	type LexiconLabel,
	type LexiconLanguage,
	type LexiconRegistryView,
	type LexiconTarget,
	normalizeLabel,
} from './lexicon.ts';

export type ContextKind = Extract<LabelKind, 'broader' | 'narrower' | 'related' | 'technology'>;

export interface LexiconTerm {
	text: string;
	lang: LexiconLanguage;
	note?: string;
}

export interface LexiconContextTerm extends LexiconTerm {
	kind: ContextKind;
	refers?: LexiconTarget;
}

export interface ConceptAmbiguity {
	text: string;
	lang: LexiconLanguage;
	alsoNames: LexiconTarget[];
	note: string;
}

export interface ConceptLexicon {
	target: LexiconTarget;
	provisional: boolean;
	preferred: (LexiconTerm & { derived: boolean })[];
	expressions: LexiconTerm[];
	translations: LexiconTerm[];
	matchingForms: number;
	context: LexiconContextTerm[];
	ambiguities: ConceptAmbiguity[];
}

export interface RecordLexicon {
	record: ConceptLexicon;
	capabilities: ConceptLexicon[];
}

const CONTEXT_KINDS: ReadonlySet<LabelKind> = new Set(['broader', 'narrower', 'related', 'technology']);
const sameTarget = (a: LexiconTarget, b: LexiconTarget) => a.kind === b.kind && a.id === b.id;

function term(label: LexiconLabel): LexiconTerm {
	return { text: label.text, lang: label.lang, ...(label.note ? { note: label.note } : {}) };
}

function conceptLexicon(
	target: LexiconTarget,
	derivedName: string,
	entries: readonly LexiconEntry[],
	lexicon: Pick<Lexicon, 'ambiguities'>,
): ConceptLexicon {
	const labels = entries.flatMap((entry) => entry.labels);
	const preferred: ConceptLexicon['preferred'] = [{ text: derivedName, lang: 'en', derived: true }];
	for (const label of labels.filter((label) => label.kind === 'preferred' && label.lang !== 'en'))
		if (!preferred.some((entry) => entry.lang === label.lang)) preferred.push({ ...term(label), derived: false });
	const named = new Set(preferred.map((entry) => `${entry.lang} ${normalizeLabel(entry.text)}`));
	const standIn = labels.filter(
		(label) =>
			(label.kind === 'equivalent' || label.kind === 'preferred') &&
			!named.has(`${label.lang} ${normalizeLabel(label.text)}`),
	);
	return {
		target,
		provisional: entries.some((entry) => entry.status === 'provisional'),
		preferred,
		expressions: standIn.filter((label) => label.lang === 'en').map(term),
		translations: standIn.filter((label) => label.lang !== 'en').map(term),
		matchingForms: labels.filter((label) => label.kind === 'hidden').length,
		context: labels
			.filter((label) => CONTEXT_KINDS.has(label.kind))
			.map((label) => ({
				...term(label),
				kind: label.kind as ContextKind,
				...(label.refers ? { refers: label.refers } : {}),
			})),
		ambiguities: lexicon.ambiguities
			.filter((ambiguity) => ambiguity.targets.some((other) => sameTarget(other, target)))
			.map((ambiguity) => ({
				text: ambiguity.text,
				lang: ambiguity.lang,
				alsoNames: ambiguity.targets.filter((other) => !sameTarget(other, target)),
				note: ambiguity.note,
			})),
	};
}

const isEmpty = (concept: ConceptLexicon) =>
	concept.preferred.length === 1 &&
	concept.expressions.length + concept.translations.length + concept.context.length + concept.ambiguities.length ===
		0 &&
	concept.matchingForms === 0;

export function recordLexicon(
	recordId: string,
	lexicon: Pick<Lexicon, 'entries' | 'ambiguities'>,
	registry: LexiconRegistryView,
): RecordLexicon | null {
	const record = registry.patterns.find((pattern) => pattern.id === recordId);
	if (!record) return null;
	const entriesOf = (target: LexiconTarget) => lexicon.entries.filter((entry) => sameTarget(entry.target, target));
	const own: LexiconTarget = { kind: 'record', id: record.id };
	return {
		record: conceptLexicon(own, record.title, entriesOf(own), lexicon),
		capabilities: record.capabilities
			.map((phrase) => {
				const target: LexiconTarget = { kind: 'capability', id: phrase };
				return conceptLexicon(target, phrase, entriesOf(target), lexicon);
			})
			.filter((concept) => !isEmpty(concept)),
	};
}
