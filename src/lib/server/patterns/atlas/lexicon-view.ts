import lexiconJson from '#patterns/lexicon.json';
import type { Lexicon, LexiconTarget } from '#patterns/lexicon.ts';
import {
	type ConceptLexicon,
	type LexiconContextTerm,
	type LexiconTerm,
	recordLexicon,
} from '#patterns/lexicon-projection.ts';
import type { LexicalSpan } from '#patterns/lexicon-resolver.ts';
import { INFRASTRUCTURE_NEEDS } from '#patterns/schema.ts';
import { lexicalResolution } from '#patterns/search.ts';
import { REGISTRY, type Registry } from '../registry';

export interface LexiconShelfTerm {
	text: string;
	lang: string;
	aside?: string;
}

export interface LexiconShelf {
	heading: string;
	terms: LexiconShelfTerm[];
}

export interface AnatomyLexicon {
	words: number;
	shelves: LexiconShelf[];
	remarks: string[];
}

export const FINDER_NOTE_SPANS = 6;
const NAMES_PER_SPAN = 3;

const LANGUAGE_NAME: Record<string, string> = { en: 'English', de: 'German', ru: 'Russian' };

const CONTEXT_ASIDE: Record<LexiconContextTerm['kind'], string> = {
	broader: 'broader term',
	narrower: 'narrower term',
	related: 'related term',
	technology: 'technology',
};

export function targetName(target: LexiconTarget, registry: Registry = REGISTRY): string {
	switch (target.kind) {
		case 'record':
			return registry.patterns.find((pattern) => pattern.id === target.id)?.title ?? target.id;
		case 'capability':
			return `“${target.id}” (capability)`;
		case 'need':
			return `${INFRASTRUCTURE_NEEDS.find((need) => need.id === target.id)?.title ?? target.id} (infrastructure need)`;
		default:
			return `${target.id} (technology)`;
	}
}

const shelfTerm = (term: LexiconTerm, aside?: string): LexiconShelfTerm => ({
	text: term.text,
	lang: term.lang,
	...(aside ? { aside } : {}),
});

function contextAside(term: LexiconContextTerm, registry: Registry): string {
	return [CONTEXT_ASIDE[term.kind], term.refers ? `names ${targetName(term.refers, registry)}` : '', term.note ?? '']
		.filter((part) => part.length > 0)
		.join(' · ');
}

function conceptShelves(reading: ConceptLexicon, registry: Registry): LexiconShelf[] {
	return [
		{
			heading: 'Preferred label',
			terms: reading.preferred.map((term) =>
				shelfTerm(term, term.derived ? `${LANGUAGE_NAME[term.lang]}, its title` : LANGUAGE_NAME[term.lang]),
			),
		},
		{ heading: 'Also said', terms: reading.expressions.map((term) => shelfTerm(term)) },
		{ heading: 'Translations', terms: reading.translations.map((term) => shelfTerm(term, LANGUAGE_NAME[term.lang])) },
		{
			heading: 'Context only, never the concept',
			terms: reading.context.map((term) => shelfTerm(term, contextAside(term, registry))),
		},
		{
			heading: 'Ambiguous',
			terms: reading.ambiguities.map((ambiguity) =>
				shelfTerm(
					ambiguity,
					`also names ${ambiguity.alsoNames.map((target) => targetName(target, registry)).join(' and ')} · ${ambiguity.note}`,
				),
			),
		},
	].filter((shelf) => shelf.terms.length > 0);
}

function capabilityShelf(reading: ConceptLexicon, registry: Registry): LexiconShelf {
	return {
		heading: `Its capability “${reading.target.id}”`,
		terms: [
			...reading.expressions.map((term) => shelfTerm(term, 'also said')),
			...reading.translations.map((term) => shelfTerm(term, LANGUAGE_NAME[term.lang])),
			...reading.context.map((term) => shelfTerm(term, contextAside(term, registry))),
			...reading.ambiguities.map((ambiguity) =>
				shelfTerm(
					ambiguity,
					`ambiguous: also names ${ambiguity.alsoNames.map((target) => targetName(target, registry)).join(' and ')}`,
				),
			),
		],
	};
}

export function anatomyLexicon(recordId: string, registry: Registry = REGISTRY): AnatomyLexicon | null {
	const reading = recordLexicon(recordId, lexiconJson as Lexicon, registry);
	if (!reading) return null;
	const shelves = [
		...conceptShelves(reading.record, registry),
		...reading.capabilities.map((capability) => capabilityShelf(capability, registry)),
	].filter((shelf) => shelf.terms.length > 0);
	const concepts = [reading.record, ...reading.capabilities];
	const hidden = concepts.reduce((sum, concept) => sum + concept.matchingForms, 0);
	const remarks = [
		hidden > 0
			? `Also matched through ${hidden} compact ${hidden === 1 ? 'form' : 'forms'} (acronyms, misspellings) that the lexicon never displays.`
			: '',
		concepts.some((concept) => concept.provisional)
			? 'Some of these words are provisional: kept, but their classification is a best fit awaiting review.'
			: '',
	].filter((remark) => remark.length > 0);
	return {
		words: shelves.reduce((sum, shelf) => sum + shelf.terms.length, 0),
		shelves,
		remarks,
	};
}

function spanNote(span: LexicalSpan, registry: Registry): string {
	const written = `“${span.written}”`;
	if (span.negated) return `${written} negated, not widened`;
	const targets = [
		...new Map(span.candidates.map((candidate) => [`${candidate.target.kind}:${candidate.target.id}`, candidate])),
	].map(([, candidate]) => candidate);
	const shown = targets.slice(0, NAMES_PER_SPAN);
	const more = targets.length > shown.length ? ` (+${targets.length - shown.length})` : '';
	const languages = [...new Set(span.candidates.map((candidate) => candidate.lang))].filter((lang) => lang !== 'en');
	const said =
		languages.length > 0 ? `${written} (${languages.map((lang) => LANGUAGE_NAME[lang]).join(', ')})` : written;
	const names = (separator: string) => shown.map((candidate) => targetName(candidate.target, registry)).join(separator);
	switch (span.outcome) {
		case 'ambiguous':
			return `${said} is ambiguous: ${names(' or ')}${more}, so it is not widened`;
		case 'contextual':
			return `${said} only hints at ${names(', ')}${more}`;
		default:
			return `${said} → ${names(', ')}${more}`;
	}
}

export function finderLexicalNote(q: string, registry: Registry = REGISTRY): string {
	if (q.trim() === '') return '';
	const resolution = lexicalResolution(q, registry.patterns);
	if (resolution.status === 'refused') return 'Lexicon: not read (too long); only the literal words were searched.';
	if (resolution.spans.length === 0) return '';
	const shown = resolution.spans.slice(0, FINDER_NOTE_SPANS).map((span) => spanNote(span, registry));
	const omitted = resolution.spans.length - shown.length + resolution.omittedSpans;
	return `Lexicon: ${shown.join('; ')}${omitted > 0 ? `; +${omitted} more` : ''}.`;
}
