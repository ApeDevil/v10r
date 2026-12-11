/**
 * The lexical resolver: which canonical concepts a request's words point at, as evidence only.
 * Outcomes, evidence and bounds: `docs/blueprint/architecture/domain-lexicon/resolver.md`.
 */
import {
	type DerivedLabel,
	derivedLabels,
	type LabelKind,
	LEXICON_BOUNDS,
	LEXICON_LANGUAGES,
	type Lexicon,
	type LexiconLanguage,
	type LexiconProvenance,
	type LexiconRegistryView,
	type LexiconTarget,
	normalizeLabel,
	resolveTarget,
	STAND_IN_KINDS,
} from './lexicon.ts';
import { MAX_ARG_CHARS } from './query-contract.ts';
import { stem } from './search.ts';

export const RESOLUTION_BOUNDS = {
	maxInputChars: MAX_ARG_CHARS,
	maxTokens: 64,
	maxSpanWords: LEXICON_BOUNDS.maxLabelWords,
	maxCandidatesPerSpan: 10,
	maxSpans: 32,
	maxContexts: 16,
	negationReach: 3,
} as const;

export type SpanOutcome = 'exact' | 'resolved' | 'ambiguous' | 'contextual';
export type ResolutionStatus = 'resolved' | 'ambiguous' | 'insufficient' | 'unmatched';
export type RefusalReason = 'not-text' | 'too-many-characters' | 'too-many-tokens';
export type NormalizationStep =
	| 'nfkc'
	| 'lowercase'
	| 'fold-marks'
	| 'fold-sharp-s'
	| 'separators'
	| 'english-suffix-fold';
export type LabelOrigin = LexiconProvenance | DerivedLabel['from'];

export interface LexicalCandidate {
	target: LexiconTarget;
	label: string;
	kind: LabelKind;
	lang: LexiconLanguage;
	origin: LabelOrigin;
	refers?: LexiconTarget;
	contextSupport: number;
}

export interface LexicalSpan {
	written: string;
	form: string;
	start: number;
	end: number;
	outcome: SpanOutcome;
	negated: boolean;
	declaredAmbiguity: boolean;
	steps: NormalizationStep[];
	candidates: LexicalCandidate[];
	omittedCandidates: number;
}

export type LexicalResolution =
	| { status: 'refused'; reason: RefusalReason; limit: number }
	| {
			status: ResolutionStatus;
			targets: LexiconTarget[];
			contexts: string[];
			spans: LexicalSpan[];
			omittedSpans: number;
	  };

interface IndexedLabel {
	target: LexiconTarget;
	label: string;
	kind: LabelKind;
	lang: LexiconLanguage;
	origin: LabelOrigin;
	refers?: LexiconTarget;
}

export interface LexiconIndex {
	readonly phrases: ReadonlyMap<string, readonly IndexedLabel[]>;
	readonly foldedPhrases: ReadonlyMap<string, readonly IndexedLabel[]>;
	readonly identifiers: ReadonlySet<string>;
	readonly identifierWords: number;
	readonly categories: ReadonlySet<string>;
	readonly targetCategories: ReadonlyMap<string, readonly string[]>;
	readonly declaredAmbiguities: ReadonlySet<string>;
}

const targetKey = (target: LexiconTarget) => `${target.kind}:${target.id}`;
const foldPhrase = (form: string) => form.split(' ').map(stem).join(' ');

const KIND_RANK: Record<LabelKind, number> = {
	identifier: 0,
	preferred: 1,
	equivalent: 2,
	hidden: 3,
	narrower: 4,
	broader: 5,
	related: 6,
	technology: 7,
};
const LANGUAGE_RANK = new Map(LEXICON_LANGUAGES.map((lang, rank) => [lang, rank]));

export const NEGATION_CUES: ReadonlySet<string> = new Set([
	'not',
	'no',
	'without',
	'never',
	'none',
	'nor',
	'except',
	'excluding',
	'non',
	'nicht',
	'kein',
	'keine',
	'keinen',
	'keinem',
	'keiner',
	'keines',
	'ohne',
	'nie',
	'niemals',
	'ausser',
	'ausgenommen',
	'не',
	'нет',
	'без',
	'кроме',
	'ни',
	'никогда',
]);
export const COORDINATORS: ReadonlySet<string> = new Set(['or', 'and', 'nor', 'oder', 'und', 'noch', 'или', 'и', 'ни']);

const BOUNDARY_PUNCTUATION = /[,;:!?…()[\]{}<>"“”„«»‹›|/\\\n\r]/u;
const WORD = /[\p{L}\p{N}\p{M}]+/gu;
const APOSTROPHE = /^['’]$/u;

export function compileLexicon(
	lexicon: Pick<Lexicon, 'entries' | 'ambiguities'>,
	registry: LexiconRegistryView,
): LexiconIndex {
	const phrases = new Map<string, IndexedLabel[]>();
	const foldedPhrases = new Map<string, IndexedLabel[]>();
	const categoriesByTarget = new Map<string, Set<string>>();
	const addCategories = (target: LexiconTarget, more: readonly string[]) => {
		const set = categoriesByTarget.get(targetKey(target)) ?? new Set<string>();
		for (const category of more) set.add(category);
		categoriesByTarget.set(targetKey(target), set);
	};
	const add = (form: string, label: IndexedLabel) => {
		if (form === '') return;
		phrases.set(form, [...(phrases.get(form) ?? []), label]);
		if (label.lang === 'en') {
			const folded = foldPhrase(form);
			foldedPhrases.set(folded, [...(foldedPhrases.get(folded) ?? []), label]);
		}
		const resolved = resolveTarget(label.target, registry);
		if (resolved.ok) addCategories(label.target, resolved.categories);
	};

	for (const entry of lexicon.entries) {
		addCategories(entry.target, [entry.context]);
		for (const label of entry.labels) {
			if (label.kind === 'identifier') continue;
			add(normalizeLabel(label.text), {
				target: entry.target,
				label: label.text,
				kind: label.kind,
				lang: label.lang,
				origin: label.provenance ?? entry.provenance,
				...(label.refers ? { refers: label.refers } : {}),
			});
		}
	}
	for (const derived of derivedLabels(lexicon, registry)) {
		if (derived.kind === 'identifier') continue;
		add(normalizeLabel(derived.text), {
			target: derived.target,
			label: derived.text,
			kind: derived.kind,
			lang: derived.lang,
			origin: derived.from,
		});
	}

	const identifiers = new Set(registry.patterns.map((record) => record.id));
	for (const record of registry.patterns) addCategories({ kind: 'record', id: record.id }, [record.category]);
	return {
		phrases,
		foldedPhrases,
		identifiers,
		identifierWords: Math.max(1, ...[...identifiers].map((id) => id.split('-').length)),
		categories: new Set(registry.categories.map((category) => category.id)),
		targetCategories: new Map([...categoriesByTarget].map(([key, set]) => [key, [...set].sort()])),
		declaredAmbiguities: new Set(lexicon.ambiguities.map((entry) => `${entry.lang} ${normalizeLabel(entry.text)}`)),
	};
}

interface Token {
	form: string;
	start: number;
	end: number;
	clause: number;
	joinedByHyphen: boolean;
	negates: boolean;
}

function tokenize(text: string): Token[] {
	const tokens: Token[] = [];
	let clause = 0;
	let previousEnd = 0;
	for (const match of text.matchAll(WORD)) {
		const start = match.index;
		const end = start + match[0].length;
		const gap = text.slice(previousEnd, start);
		if (tokens.length > 0 && (BOUNDARY_PUNCTUATION.test(gap) || (gap.includes('.') && /\s/.test(gap)))) clause++;
		const previous = tokens.at(-1);
		for (const form of normalizeLabel(match[0]).split(' ')) {
			if (form === '') continue;
			const contraction = form === 't' && previous !== undefined && previous.form.endsWith('n') && APOSTROPHE.test(gap);
			tokens.push({
				form,
				start,
				end,
				clause,
				joinedByHyphen: tokens.length > 0 && gap === '-',
				negates: NEGATION_CUES.has(form) || contraction,
			});
		}
		previousEnd = end;
	}
	return tokens;
}

function normalizationSteps(written: string, folded: boolean): NormalizationStep[] {
	const steps: NormalizationStep[] = [];
	const compatible = written.normalize('NFKC');
	if (compatible !== written) steps.push('nfkc');
	const lower = compatible.toLowerCase();
	if (lower !== compatible) steps.push('lowercase');
	if (/\p{M}/u.test(lower.normalize('NFD'))) steps.push('fold-marks');
	if (lower.includes('ß')) steps.push('fold-sharp-s');
	if (/[^\p{L}\p{N}\p{M}\s]/u.test(compatible) || /\s{2,}|[^\S ]/u.test(compatible)) steps.push('separators');
	if (folded) steps.push('english-suffix-fold');
	return steps;
}

interface RawSpan {
	from: number;
	to: number;
	labels: readonly IndexedLabel[];
	folded: boolean;
	identifier: boolean;
}

function findSpans(text: string, tokens: readonly Token[], index: LexiconIndex): RawSpan[] {
	const claimed = new Array<boolean>(tokens.length).fill(false);
	const spans: RawSpan[] = [];
	const sameClause = (from: number, to: number) => tokens[from].clause === tokens[to].clause;

	for (let from = 0; from < tokens.length; from++) {
		if (tokens[from].joinedByHyphen) continue;
		for (let length = Math.min(index.identifierWords, tokens.length - from); length >= 1; length--) {
			const to = from + length - 1;
			if (to + 1 < tokens.length && tokens[to + 1].joinedByHyphen) continue;
			if (!tokens.slice(from + 1, to + 1).every((token) => token.joinedByHyphen)) continue;
			const id = text.slice(tokens[from].start, tokens[to].end).toLowerCase();
			if (!index.identifiers.has(id)) continue;
			spans.push({
				from,
				to,
				labels: [{ target: { kind: 'record', id }, label: id, kind: 'identifier', lang: 'en', origin: 'id' }],
				folded: false,
				identifier: true,
			});
			claimed.fill(true, from, to + 1);
			from = to;
			break;
		}
	}

	for (let from = 0; from < tokens.length; from++) {
		if (claimed[from]) continue;
		for (let length = Math.min(RESOLUTION_BOUNDS.maxSpanWords, tokens.length - from); length >= 1; length--) {
			const to = from + length - 1;
			if (!sameClause(from, to) || claimed.slice(from, to + 1).some(Boolean)) continue;
			const form = tokens
				.slice(from, to + 1)
				.map((token) => token.form)
				.join(' ');
			const exact = index.phrases.get(form);
			const folded = exact ? undefined : index.foldedPhrases.get(foldPhrase(form));
			const labels = exact ?? folded;
			if (!labels) continue;
			spans.push({ from, to, labels, folded: !exact, identifier: false });
			claimed.fill(true, from, to + 1);
			from = to;
			break;
		}
	}
	return spans.sort((a, b) => a.from - b.from);
}

function negatedSpans(tokens: readonly Token[], spans: readonly RawSpan[]): boolean[] {
	const negated: boolean[] = [];
	spans.forEach((span, position) => {
		const floor = position > 0 ? spans[position - 1].to + 1 : 0;
		let cue = false;
		for (let at = span.from - 1; at >= Math.max(floor, span.from - RESOLUTION_BOUNDS.negationReach); at--) {
			if (tokens[at].clause !== tokens[span.from].clause) break;
			if (tokens[at].negates) {
				cue = true;
				break;
			}
		}
		const previous = spans[position - 1];
		const between = previous ? tokens.slice(previous.to + 1, span.from) : [];
		const coordinated =
			previous !== undefined &&
			negated[position - 1] &&
			tokens[previous.to].clause === tokens[span.from].clause &&
			between.length > 0 &&
			between.length <= 2 &&
			between.every((token) => COORDINATORS.has(token.form) || token.negates);
		negated.push(cue || coordinated);
	});
	return negated;
}

const compareLabels = (a: IndexedLabel, b: IndexedLabel) =>
	KIND_RANK[a.kind] - KIND_RANK[b.kind] ||
	(LANGUAGE_RANK.get(a.lang) ?? 0) - (LANGUAGE_RANK.get(b.lang) ?? 0) ||
	(a.label < b.label ? -1 : a.label > b.label ? 1 : 0);

function bestLabelPerTarget(labels: readonly IndexedLabel[]): IndexedLabel[] {
	const best = new Map<string, IndexedLabel>();
	for (const label of labels) {
		const key = targetKey(label.target);
		const current = best.get(key);
		if (!current || compareLabels(label, current) < 0) best.set(key, label);
	}
	return [...best.values()];
}

function spanOutcome(labels: readonly IndexedLabel[], folded: boolean): SpanOutcome {
	const standIns = labels.filter((label) => STAND_IN_KINDS.has(label.kind));
	if (standIns.length >= 2) return 'ambiguous';
	if (standIns.length === 1)
		return !folded && (standIns[0].kind === 'identifier' || standIns[0].kind === 'preferred') ? 'exact' : 'resolved';
	return 'contextual';
}

export interface ResolutionOptions {
	contexts?: readonly string[];
}

export function resolveTerms(
	request: unknown,
	index: LexiconIndex,
	options: ResolutionOptions = {},
): LexicalResolution {
	if (typeof request !== 'string') return { status: 'refused', reason: 'not-text', limit: 0 };
	if (request.length > RESOLUTION_BOUNDS.maxInputChars)
		return { status: 'refused', reason: 'too-many-characters', limit: RESOLUTION_BOUNDS.maxInputChars };
	const tokens = tokenize(request);
	if (tokens.length > RESOLUTION_BOUNDS.maxTokens)
		return { status: 'refused', reason: 'too-many-tokens', limit: RESOLUTION_BOUNDS.maxTokens };

	const raw = findSpans(request, tokens, index);
	const negated = negatedSpans(tokens, raw);
	const perSpan = raw.map((span) => {
		const labels = bestLabelPerTarget(span.labels);
		return { span, labels, outcome: spanOutcome(labels, span.folded) };
	});

	const contexts = new Set(
		(options.contexts ?? []).filter((context) => index.categories.has(context)).slice(0, RESOLUTION_BOUNDS.maxContexts),
	);
	perSpan.forEach(({ labels, outcome }, position) => {
		if (negated[position] || (outcome !== 'exact' && outcome !== 'resolved')) return;
		for (const label of labels.filter((entry) => STAND_IN_KINDS.has(entry.kind)))
			for (const category of index.targetCategories.get(targetKey(label.target)) ?? []) contexts.add(category);
	});
	const support = (target: LexiconTarget) =>
		(index.targetCategories.get(targetKey(target)) ?? []).filter((category) => contexts.has(category)).length;

	const spans: LexicalSpan[] = perSpan.map(({ span, labels, outcome }, position) => {
		const candidates = labels
			.map((label) => ({ label, contextSupport: support(label.target), standIn: STAND_IN_KINDS.has(label.kind) }))
			.sort(
				(a, b) =>
					Number(b.standIn) - Number(a.standIn) ||
					b.contextSupport - a.contextSupport ||
					compareLabels(a.label, b.label) ||
					(targetKey(a.label.target) < targetKey(b.label.target) ? -1 : 1),
			);
		const form = tokens
			.slice(span.from, span.to + 1)
			.map((token) => token.form)
			.join(' ');
		const written = request.slice(tokens[span.from].start, tokens[span.to].end);
		const kept = candidates.slice(0, RESOLUTION_BOUNDS.maxCandidatesPerSpan);
		return {
			written,
			form,
			start: tokens[span.from].start,
			end: tokens[span.to].end,
			outcome,
			negated: negated[position],
			declaredAmbiguity:
				outcome === 'ambiguous' && labels.some((label) => index.declaredAmbiguities.has(`${label.lang} ${form}`)),
			steps: span.identifier
				? written === written.toLowerCase()
					? []
					: ['lowercase']
				: normalizationSteps(written, span.folded),
			candidates: kept.map(({ label, contextSupport }) => ({
				target: label.target,
				label: label.label,
				kind: label.kind,
				lang: label.lang,
				origin: label.origin,
				...(label.refers ? { refers: label.refers } : {}),
				contextSupport,
			})),
			omittedCandidates: candidates.length - kept.length,
		};
	});

	const positive = spans.filter((span) => !span.negated);
	const status: ResolutionStatus = positive.some((span) => span.outcome === 'ambiguous')
		? 'ambiguous'
		: positive.some((span) => span.outcome === 'exact' || span.outcome === 'resolved')
			? 'resolved'
			: spans.length > 0
				? 'insufficient'
				: 'unmatched';
	const targets = new Map<string, LexiconTarget>();
	if (status === 'resolved')
		for (const span of positive)
			if (span.outcome === 'exact' || span.outcome === 'resolved')
				targets.set(targetKey(span.candidates[0].target), span.candidates[0].target);

	return {
		status,
		targets: [...targets.values()],
		contexts: [...contexts].sort(),
		spans: spans.slice(0, RESOLUTION_BOUNDS.maxSpans),
		omittedSpans: Math.max(0, spans.length - RESOLUTION_BOUNDS.maxSpans),
	};
}
