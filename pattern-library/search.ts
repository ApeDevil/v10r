/**
 * Pattern search: the ONE tokenizer and scorer behind every reader of the registry — the
 * stdio MCP (relative import, bare Bun), the hosted MCP and Vely's `search_pattern_library`
 * (through `$patterns`). Pure and deterministic: same query, same registry → same ranking.
 * Framework-free and filesystem-free, like `schema.ts`.
 *
 * The ranking is lexical, sized for a corpus of a few hundred short records — no embeddings,
 * no network, nothing to deploy. Each query term earns the weight of the BEST field it appears
 * in (a term repeated across title, keywords and summary is one match, not three), scaled by
 * its rarity across the registry (IDF: "data" in sixty records says little, "stampede" in two
 * says a lot), and the sum is scaled by COVERAGE — the IDF-weighted share of the query that
 * matched at all — so a record answering the whole question outranks one answering a word of
 * it loudly. Coverage also grades every hit `strong | partial | weak`, which is how a query the
 * registry does not cover reads as "weak" instead of as a confident answer.
 * Beside its declared fields a record is found by its intent phrases (`intents.json`): how people ask
 * for it before they know its name. They rank and grade a hit; `declaredScore`, `declaredStrength`,
 * `ownCoverage` and `structuredCoverage` leave them out, so they never authorize an adoption.
 * A German or Russian request ranks by the English terms its words stand for (`word-translations.json`);
 * those never authorize an adoption either, and a span the Domain Lexicon resolves is read by the lexicon alone.
 * `pattern-library/bench/` holds the relevance sets this was measured against.
 */

import { type EverydayReading, everydayReading, nearestToUncoveredPart } from './everyday-requests.ts';
import intentsJson from './intents.json';
import lexiconJson from './lexicon.json';
import {
	type LabelKind,
	type Lexicon,
	type LexiconLanguage,
	type LexiconTarget,
	normalizeLabel,
	STAND_IN_KINDS,
} from './lexicon.ts';
import { compileLexicon, type LexicalResolution, type LexiconIndex, resolveTerms } from './lexicon-resolver.ts';
import type { PatternRecord } from './schema.ts';
import { translateRequest } from './word-translation.ts';

/** Query noise: function words and the filler of a typed request ("should", "want", "using"). */
const STOPWORDS = new Set(
	(
		'the a an of for to and with in on is how what i my we our you your it its this that these those ' +
		'be are was were can could should would will do does did not no but or if so at by from into out up ' +
		'when where which who whom why there their them they me us than then too very just also only any all some ' +
		'each every one two get make use using used want need like without over under about via per own other ' +
		'more most such same both either neither'
	).split(' '),
);

export function tokenizePatternQuery(input: string): string[] {
	return (
		input
			.toLowerCase()
			// A `+` BETWEEN two alphanumerics belongs to the term — `n+1`, `cmd+k`. Splitting on
			// it left two one-character tokens that the length filter then discarded, so the
			// registry's `n+1` keywords matched nothing and a search for "N+1" returned zero
			// rows. A spaced `+` is prose conjunction ("Superforms + Valibot") and still splits.
			.replace(/(?<=[a-z0-9])\+(?=[a-z0-9])/g, 'plus')
			.split(/[^a-z0-9]+/)
			.filter((token) => token.length >= 2 && !STOPWORDS.has(token))
	);
}

/**
 * Light suffix folding so "jobs" meets "job" and "caching" meets "cache". Deliberately crude —
 * applied identically to query and registry, so it only has to be consistent, not linguistic.
 */
export function stem(token: string): string {
	let term = token;
	if (term.length > 4 && term.endsWith('ies')) term = `${term.slice(0, -3)}y`;
	else if (term.length > 4 && term.endsWith('sses')) term = term.slice(0, -2);
	else if (term.length > 3 && term.endsWith('s') && !/(ss|us|is)$/.test(term)) term = term.slice(0, -1);
	if (term.length > 5 && term.endsWith('ing')) term = term.slice(0, -3);
	else if (term.length > 4 && term.endsWith('ed')) term = term.slice(0, -2);
	if (term.length > 3 && term.endsWith('e')) term = term.slice(0, -1);
	return term;
}

/** A text as the scorer sees it: tokenized and stem-folded — what discovery compares phrases with. */
export function patternTerms(text: string): string[] {
	return tokenizePatternQuery(text).map(stem);
}

/**
 * Lexical widening: the Domain Lexicon's resolver (`lexicon-resolver.ts`) finds which phrases of a
 * request name a canonical concept, and only a span it resolves to ONE concept (`exact` or `resolved`,
 * not negated) widens discovery: the concept's other English stand-in labels (preferred, equivalent,
 * hidden, its title or capability phrase) become alternatives for the span's words, so "throttle"
 * may match a record that says "rate limit". An ambiguous, contextual (broader, narrower, related,
 * technology) or negated span widens nothing. A span the scorer's ASCII terms cannot carry (German
 * or Russian words, a phrase of stopwords) stands in the request as one concept of its own. Widening
 * changes which records match and how the hit explains it; it never names a record.
 */

/** A phrase a span may be matched by, and the lexicon evidence for it. */
export interface Alternative {
	/** The phrase as stems. A record matches it only with EVERY word, and only phrases the request does not already say count. */
	words: string[];
	/** The lexicon label the words come from, as authored. */
	phrase: string;
	/** The canonical concept the span's label points at, `kind:id`. */
	concept: string;
	/** The lexicon label the span matched: a stand-in kind widens as the concept, any other kind only as context. */
	label: { kind: LabelKind; lang: LexiconLanguage };
}

export interface LexicalUse {
	/** The span as written in the request. */
	said: string;
	/** The span's own terms as the scorer sees them; empty when it stands in as one concept. */
	terms: string[];
	means: Alternative[];
}

/** Whether an alternative came through a label that may stand in for the request's words. */
export const standsIn = (alternative: Alternative) => STAND_IN_KINDS.has(alternative.label.kind);

export interface LexicalExpansion {
	/** Uses by the request term they widen. */
	byTerm: Map<string, LexicalUse[]>;
	/** Uses whose span has no scorer terms: each is one query concept of its own. */
	concepts: LexicalUse[];
	/** The request with those spans blanked: what the scorer's own tokenizer reads. */
	literal: string;
}

/** Every word, stopwords included, stem-folded: a phrase whose terms are fewer than these lost a word. */
const rawTerms = (text: string) =>
	text
		.toLowerCase()
		.replace(/(?<=[a-z0-9])\+(?=[a-z0-9])/g, 'plus')
		.split(/[^a-z0-9]+/)
		.filter((token) => token.length > 0)
		.map(stem);

interface LexiconView {
	index: LexiconIndex;
	/**
	 * Per label (`kind:id|lang|form`), the English stand-in labels of every lexicon entry that holds
	 * it, as terms: an entry is one sense of its concept, so "signup" widens to "registration",
	 * never to "login" in the record's other entry. Only phrases that lose no word to the stopwords.
	 */
	alternatives: Map<string, LabelPhrase[]>;
	/** For a contextual span: every English label of the entry, as the old phrase group was; it finds records, never names them. */
	contextual: Map<string, LabelPhrase[]>;
}

interface LabelPhrase {
	words: string[];
	phrase: string;
}

const lexicons = new WeakMap<readonly PatternRecord[], LexiconView>();
const conceptKey = (target: LexiconTarget) => `${target.kind}:${target.id}`;
const senseKey = (target: LexiconTarget, lang: LexiconLanguage, text: string) =>
	`${conceptKey(target)}|${lang}|${normalizeLabel(text)}`;

function lexiconOf(patterns: readonly PatternRecord[]): LexiconView {
	const cached = lexicons.get(patterns);
	if (cached) return cached;
	const lexicon = lexiconJson as Lexicon;
	const registry = {
		patterns,
		categories: [...new Set(patterns.map((pattern) => pattern.category))].map((id) => ({ id })),
	};
	const alternatives = new Map<string, LabelPhrase[]>();
	const contextual = new Map<string, LabelPhrase[]>();
	const englishTerms = (labels: readonly { text: string }[]) =>
		labels
			.map((label) => ({ terms: patternTerms(label.text), raw: rawTerms(label.text), phrase: label.text }))
			.filter(({ terms, raw }) => terms.length > 0 && terms.length === raw.length)
			.map(({ terms, phrase }) => ({ words: terms, phrase }));
	const merge = (into: Map<string, LabelPhrase[]>, key: string, more: LabelPhrase[]) =>
		into.set(
			key,
			[...(into.get(key) ?? []), ...more].filter(
				(entry, at, all) => all.findIndex((other) => other.words.join(' ') === entry.words.join(' ')) === at,
			),
		);
	for (const entry of lexicon.entries) {
		const english = entry.labels.filter((label) => label.lang === 'en' && label.kind !== 'identifier');
		const standIns = englishTerms(english.filter((label) => STAND_IN_KINDS.has(label.kind)));
		const all = englishTerms(english);
		for (const label of entry.labels.filter((label) => label.kind !== 'identifier')) {
			const key = senseKey(entry.target, label.lang, label.text);
			merge(alternatives, key, standIns);
			merge(contextual, key, all);
		}
	}
	const view = { index: compileLexicon(lexicon, registry), alternatives, contextual };
	lexicons.set(patterns, view);
	return view;
}

/** The lexicon's reading of `request`, from the index the scorer widens with; `contexts` are registry categories. */
export function lexicalResolution(
	request: string,
	patterns: readonly PatternRecord[],
	contexts: readonly string[] = [],
): LexicalResolution {
	return resolveTerms(request, lexiconOf(patterns).index, { contexts });
}

/** What the scorer's tokenizer reads without loss: a span written in anything else stands in as one concept. */
const SCORER_SCRIPT = /^[\x20-\x7e]*$/;

/** How the lexicon widens `request` over `patterns` (the corpus, as `scorePatterns` takes it). */
export function lexicalExpansion(request: string, patterns: readonly PatternRecord[]): LexicalExpansion {
	const view = lexiconOf(patterns);
	const resolution = resolveTerms(request, view.index);
	const byTerm = new Map<string, LexicalUse[]>();
	const concepts: LexicalUse[] = [];
	let literal = request;
	if (resolution.status === 'refused') return { byTerm, concepts, literal };
	const said = new Set(patternTerms(request));
	for (const span of resolution.spans) {
		if (span.negated || span.outcome === 'ambiguous') continue;
		// One concept for exact or resolved; every related concept for a contextual span.
		const senses = span.outcome === 'contextual' ? span.candidates : span.candidates.slice(0, 1);
		const terms = SCORER_SCRIPT.test(span.written) ? patternTerms(span.written) : [];
		const own = terms.join(' ');
		const means = senses.flatMap((sense) =>
			(
				(span.outcome === 'contextual' ? view.contextual : view.alternatives).get(
					senseKey(sense.target, sense.lang, sense.label),
				) ?? []
			)
				.filter(({ words }) => words.join(' ') !== own && !words.every((word) => said.has(word)))
				.map(({ words, phrase }) => ({
					words,
					phrase,
					concept: conceptKey(sense.target),
					label: { kind: sense.kind, lang: sense.lang },
				})),
		);
		if (means.length === 0) continue;
		const use: LexicalUse = { said: span.written, terms, means };
		if (terms.length === 0) {
			concepts.push(use);
			literal = `${literal.slice(0, span.start)}${' '.repeat(span.end - span.start)}${literal.slice(span.end)}`;
		} else for (const term of new Set(terms)) byTerm.set(term, [...(byTerm.get(term) ?? []), use]);
	}
	return { byTerm, concepts, literal };
}

/** A shorter word in another script is taken for a function word ("für", "без"), like an English stopword. */
const MIN_UNREAD_LENGTH = 4;

/**
 * The words of `request` nothing translates: they weigh against every record and match none.
 * A reader is told, because the registry is indexed in English.
 */
export function unreadWords(request: string, patterns: readonly PatternRecord[]): string[] {
	const literal = new Set(lexicalExpansion(request, patterns).literal.match(/[\p{L}\p{M}\p{N}]+/gu) ?? []);
	const untranslated =
		askedWords(request, indexOf(patterns))
			?.filter((word) => word.terms.length === 0)
			.map((word) => word.said) ?? [...literal].filter((word) => !SCORER_SCRIPT.test(word));
	return [...new Set(untranslated)].filter((word) => word.length >= MIN_UNREAD_LENGTH && literal.has(word));
}

/** Below this share of the query matched, a hit is an incidental overlap, not an answer. */
const STRONG_COVERAGE = 0.6;
const PARTIAL_COVERAGE = 0.35;
/** A synonym phrase counts for less than the request's own word: it is evidence one step removed. */
const SYNONYM_DISCOUNT = 0.8;
/** A related, broader, narrower or technology label is context, not the concept: half a stand-in's weight. */
const CONTEXTUAL_SHARE = 0.5;
/** A query term this long may also match as a prefix ("virtual" → "virtualized"), at half weight. */
const MIN_PREFIX_LENGTH = 4;

const INTENT_WEIGHT = 2;
/**
 * A word found only in intent phrases (`intents.json`) ranks the record but is half the evidence
 * for its grade: those phrases say how people ask, not what the record promises.
 */
const INTENT_EVIDENCE_SHARE = 0.5;

const INTENTS: Readonly<Record<string, readonly string[] | undefined>> = intentsJson;

export type MatchStrength = 'strong' | 'partial' | 'weak';

export interface Scored {
	pattern: PatternRecord;
	score: number;
	declaredScore: number;
	/** The query's own words that matched, as typed (before suffix folding). */
	matchedTerms: string[];
	matchedFields: string[];
	/** IDF-weighted share of the query that matched, 0-1. */
	coverage: number;
	strength: MatchStrength;
	declaredStrength: MatchStrength;
	/**
	 * IDF-weighted share of the query found in the record's OWN naming fields — id, title, declared
	 * capabilities — rather than in its description or keywords (0-1).
	 */
	ownCoverage: number;
	/** The same share over the naming fields plus keywords: what is NOT only in the description. */
	structuredCoverage: number;
	everyday?: { phrase: string; place: number };
	/** Query words that matched only through the lexicon: what was said, the record's phrase, and the concept and label that bridged them. */
	viaSynonym: { said: string; matched: string; phrase: string; concept: string; label: Alternative['label'] }[];
}

/**
 * Field → weight. A term scores the weight of the best field it occurs in. The id is indexed
 * WITHOUT its `<category>-` prefix: that prefix is a namespace, and indexing it let every light
 * `architecture-*` row outrank the deep card for "architecture" — while the rest of the id is
 * often the pattern's canonical name where the title paraphrases it ("layered RAG" is
 * `layered-rag`, titled "Grounded retrieval with a corpus map").
 */
const FIELD_WEIGHTS: Array<[string, number, (p: PatternRecord) => string[]]> = [
	['id', 4, (p) => [p.id.startsWith(`${p.category}-`) ? p.id.slice(p.category.length + 1) : p.id]],
	['title', 5, (p) => [p.title]],
	['keywords', 4, (p) => p.keywords],
	['capabilities', 4, (p) => p.capabilities],
	['category', 2, (p) => [p.category]],
	['summary', 2, (p) => [p.summary]],
	// The problem-language field: "Use when you need …" is how a developer phrases the need.
	['when_to_use', 2, (p) => [p.when_to_use]],
	['invariants', 1, (p) => p.invariants.map((invariant) => invariant.text)],
];

interface FieldHit {
	weight: number;
	field: string;
}

interface SearchIndex {
	terms: Array<Map<string, FieldHit>>;
	/** Per record, the terms of its own naming fields: id, title, declared capabilities. */
	own: Array<Set<string>>;
	/** Per record, the terms of its structured fields: the naming fields plus keywords (no description). */
	structured: Array<Set<string>>;
	/** Per record, its whole naming phrases (as joined terms) and, in `structuredPhrases`, its keywords too. */
	ownPhrases: Array<Set<string>>;
	structuredPhrases: Array<Set<string>>;
	idf: (term: string) => number;
	intents: Array<Set<string>>;
	intentPhrases: Array<Set<string>[]>;
	/** Rarity over the declared fields and the intent phrases together: what ranking weighs with. */
	askedIdf: (term: string) => number;
	asks: (term: string) => boolean;
	vocabulary: string[];
}

/** Built once per corpus array and reused: query cost is a lookup, not a re-tokenization. */
const indexes = new WeakMap<readonly PatternRecord[], SearchIndex>();

function indexOf(patterns: readonly PatternRecord[]): SearchIndex {
	const cached = indexes.get(patterns);
	if (cached) return cached;
	const terms = patterns.map((pattern) => {
		const best = new Map<string, FieldHit>();
		for (const [field, weight, getter] of FIELD_WEIGHTS) {
			for (const term of getter(pattern).flatMap(tokenizePatternQuery).map(stem)) {
				if ((best.get(term)?.weight ?? 0) < weight) best.set(term, { weight, field });
			}
		}
		return best;
	});
	const namingOf = (pattern: PatternRecord) => [
		pattern.id.startsWith(`${pattern.category}-`) ? pattern.id.slice(pattern.category.length + 1) : pattern.id,
		pattern.title,
		...pattern.capabilities,
	];
	const own = patterns.map((pattern) => new Set(namingOf(pattern).flatMap(patternTerms)));
	const structured = patterns.map(
		(pattern, position) => new Set([...own[position], ...pattern.keywords.flatMap(patternTerms)]),
	);
	const phrases = (texts: readonly string[]) => new Set(texts.map((text) => patternTerms(text).join(' ')));
	const ownPhrases = patterns.map((pattern) => phrases(namingOf(pattern)));
	const structuredPhrases = patterns.map((pattern) => phrases([...namingOf(pattern), ...pattern.keywords]));
	const intentPhrases = patterns.map((pattern) =>
		(INTENTS[pattern.id] ?? []).map((phrase) => new Set(patternTerms(phrase))),
	);
	const intents = intentPhrases.map((phrases) => new Set(phrases.flatMap((phrase) => [...phrase])));
	const total = patterns.length;
	// BM25's IDF with Lucene's +1 inside the log: never negative, even for a term in every record.
	const rarity = (documents: readonly Iterable<string>[]) => {
		const frequency = new Map<string, number>();
		for (const document of documents) {
			for (const term of document) frequency.set(term, (frequency.get(term) ?? 0) + 1);
		}
		const idf = (term: string) => {
			const df = frequency.get(term) ?? 0;
			return Math.log(1 + (total - df + 0.5) / (df + 0.5));
		};
		return { frequency, idf };
	};
	const declared = rarity(terms.map((map) => map.keys()));
	const asked = rarity(terms.map((map, position) => new Set([...map.keys(), ...intents[position]])));
	const index: SearchIndex = {
		terms,
		own,
		structured,
		ownPhrases,
		structuredPhrases,
		idf: declared.idf,
		intents,
		intentPhrases,
		askedIdf: asked.idf,
		asks: (term) => asked.frequency.has(term),
		vocabulary: [...declared.frequency.keys()].sort(),
	};
	indexes.set(patterns, index);
	return index;
}

/** Whether two of the request's terms stand together in one phrase the record declares or is asked for with. */
export function meetsAPhrase(terms: ReadonlySet<string>, pattern: PatternRecord): boolean {
	return [
		pattern.id.replace(/-/g, ' '),
		pattern.title,
		...pattern.capabilities,
		...pattern.keywords,
		...(INTENTS[pattern.id] ?? []),
	].some((phrase) => new Set(patternTerms(phrase).filter((term) => terms.has(term))).size >= Math.min(2, terms.size));
}

interface AskedWord {
	said: string;
	terms: string[];
	weight: number;
}

function askedWords(request: string, index: SearchIndex): AskedWord[] | undefined {
	const words = translateRequest(
		request,
		(word) => STOPWORDS.has(word.toLowerCase()) || patternTerms(word).some(index.asks),
	);
	return words?.flatMap(({ said, english }) => {
		const literal = SCORER_SCRIPT.test(said) ? patternTerms(said) : [];
		const isEnglishFiller = SCORER_SCRIPT.test(said) && literal.length === 0 && english.length === 0;
		if (isEnglishFiller) return [];
		const terms = [...new Set([...literal, ...english.flatMap(patternTerms)])].filter(index.asks);
		return [{ said, terms, weight: terms.length > 0 ? Math.max(...terms.map(index.askedIdf)) : index.askedIdf('') }];
	});
}

function strengthOf(coverage: number): MatchStrength {
	if (coverage >= STRONG_COVERAGE) return 'strong';
	return coverage >= PARTIAL_COVERAGE ? 'partial' : 'weak';
}

export function isNamedExactly(pattern: PatternRecord, request: string): boolean {
	const said = request.trim().toLowerCase();
	return pattern.id === said.replace(/\s+/g, '-') || pattern.title.toLowerCase() === said;
}

export function everydayReadingOf(request: string, patterns: readonly PatternRecord[]): EverydayReading | undefined {
	return patterns.some((pattern) => isNamedExactly(pattern, request)) ? undefined : everydayReading(request);
}

/**
 * Rank `patterns` (the corpus — pass the whole registry and filter the result, so IDF and the
 * cached index stay stable) for `query`. Records that match nothing are absent.
 */
export function scorePatterns(query: string, patterns: readonly PatternRecord[]): Scored[] {
	const reading = everydayReadingOf(query, patterns);
	const hits = lexicalHits(query, patterns);
	if (reading) return inEverydayOrder(hits, reading, patterns);
	const nearest = nearestToUncoveredPart(query);
	return nearest.size === 0 ? hits : hits.map((hit) => (nearest.has(hit.pattern.id) ? asWeak(hit) : hit));
}

const asWeak = (hit: Scored): Scored => ({ ...hit, strength: 'weak', declaredStrength: 'weak' });

function inEverydayOrder(
	hits: readonly Scored[],
	reading: EverydayReading,
	patterns: readonly PatternRecord[],
): Scored[] {
	if (reading.kind === 'uncovered') return hits.map(asWeak);
	const byId = new Map(patterns.map((pattern) => [pattern.id, pattern]));
	const found = new Map(hits.map((hit) => [hit.pattern.id, hit]));
	const best = Math.max(1, ...hits.map((hit) => hit.score));
	const named = reading.records.flatMap((id, place): Scored[] => {
		const pattern = byId.get(id);
		if (!pattern) return [];
		const hit = found.get(id);
		return [
			{
				pattern,
				score: best,
				declaredScore: hit?.declaredScore ?? 0,
				matchedTerms: hit?.matchedTerms ?? [],
				matchedFields: ['everyday', ...(hit?.matchedFields ?? [])],
				coverage: hit?.coverage ?? 0,
				strength: 'strong',
				declaredStrength: hit?.declaredStrength ?? 'weak',
				ownCoverage: hit?.ownCoverage ?? 0,
				structuredCoverage: hit?.structuredCoverage ?? 0,
				viaSynonym: hit?.viaSynonym ?? [],
				everyday: { phrase: reading.phrase, place },
			},
		];
	});
	const isNamed = new Set(named.map((hit) => hit.pattern.id));
	return [...named, ...hits.filter((hit) => !isNamed.has(hit.pattern.id))];
}

function lexicalHits(query: string, patterns: readonly PatternRecord[]): Scored[] {
	const lexical = lexicalExpansion(query, patterns);
	const typed = tokenizePatternQuery(lexical.literal);
	const byStem = new Map<string, string>();
	for (const token of typed) if (!byStem.has(stem(token))) byStem.set(stem(token), token);
	const index = indexOf(patterns);
	const wordsInConcepts = new Set(lexical.concepts.flatMap((use) => use.said.split(/[^\p{L}\p{M}\p{N}]+/u)));
	const translated = askedWords(query, index)?.filter(({ said }) => !wordsInConcepts.has(said));
	if (byStem.size === 0 && lexical.concepts.length === 0 && !translated?.length) return [];
	const widen = (uses: readonly LexicalUse[]) =>
		// A phrase of n words matched by one alternative is one concept: each word earns 1/n of its weight.
		uses.flatMap((use) =>
			use.means.map((alternative) => ({
				alternative,
				share: (standsIn(alternative) ? 1 : CONTEXTUAL_SHARE) / Math.max(1, use.terms.length),
			})),
		);
	const queryTerms = [
		...[...byStem.keys()].map((term) => ({
			term,
			said: byStem.get(term) ?? term,
			weight: index.idf(term),
			askedWeight: index.askedIdf(term),
			prefixes:
				term.length >= MIN_PREFIX_LENGTH ? index.vocabulary.filter((v) => v !== term && v.startsWith(term)) : [],
			alternatives: widen(lexical.byTerm.get(term) ?? []),
		})),
		// A span the scorer cannot read weighs what any word absent from the registry weighs.
		...lexical.concepts.map((use) => ({
			term: undefined,
			said: use.said,
			weight: index.idf(''),
			askedWeight: index.askedIdf(''),
			prefixes: [] as string[],
			alternatives: widen([use]),
		})),
	];
	const undeclaredWords = new Set(translated?.map(({ said }) => said).filter((said) => !SCORER_SCRIPT.test(said)));
	const queryWeight = queryTerms.reduce((sum, { weight }) => sum + weight, 0) + undeclaredWords.size * index.idf('');
	const askedQueryWeight =
		translated === undefined
			? queryTerms.reduce((sum, { askedWeight }) => sum + askedWeight, 0)
			: translated.reduce((sum, { weight }) => sum + weight, 0) + lexical.concepts.length * index.askedIdf('');
	const phrase = query.trim().toLowerCase();
	const asId = phrase.replace(/\s+/g, '-');
	const results: Array<Scored & { exact: boolean }> = [];
	patterns.forEach((pattern, position) => {
		const terms = index.terms[position];
		let score = 0;
		let covered = 0;
		let askedScore = 0;
		let askedCovered = 0;
		let intentCovered = 0;
		let ownCovered = 0;
		let structuredCovered = 0;
		const matchedTerms: string[] = [];
		const matchedFields = new Set<string>();
		const viaSynonym: Scored['viaSynonym'] = [];
		for (const { term, said, weight, askedWeight, prefixes, alternatives } of queryTerms) {
			const exact = term === undefined ? undefined : terms.get(term);
			let best = exact ? exact.weight * weight : 0;
			let field = exact?.field;
			let matchedTerm: string | undefined = exact ? term : undefined;
			for (const candidate of prefixes) {
				const hit = terms.get(candidate);
				if (hit && 0.5 * hit.weight * index.idf(candidate) > best) {
					best = 0.5 * hit.weight * index.idf(candidate);
					field = hit.field;
					matchedTerm = candidate;
				}
			}
			let synonym: Alternative | undefined;
			if (best === 0) {
				// Only when the term itself does not match: a whole alternative phrase the record uses stands
				// in for the word, discounted below a direct match and never above the word's own weight.
				for (const { alternative, share } of alternatives) {
					const words = alternative.words;
					// One phrase of the record stands in for one concept of the request, not for several.
					if (viaSynonym.some((entry) => entry.matched === words.join(' '))) continue;
					// …and only through what the record declares (name, capabilities, keywords): the lexicon
					// bridges vocabulary to a record's own terms, never to a passing mention in its prose.
					if (!words.every((word) => index.structured[position].has(word))) continue;
					const hits = words.map((word) => terms.get(word));
					if (hits.some((hit) => hit === undefined)) continue;
					const weakest = hits.reduce((low, hit) => (hit && low && hit.weight < low.weight ? hit : low), hits[0]);
					const value = SYNONYM_DISCOUNT * share * (weakest?.weight ?? 0) * weight;
					if (weakest && value > best) {
						best = value;
						field = weakest.field;
						synonym = alternative;
					}
				}
			}
			const declaredValue = weight > 0 ? (best / weight) * askedWeight : 0;
			const intentValue = term !== undefined && index.intents[position].has(term) ? INTENT_WEIGHT * askedWeight : 0;
			if (translated === undefined && (declaredValue > 0 || intentValue > 0)) {
				askedScore += Math.max(declaredValue, intentValue);
				askedCovered += askedWeight;
			}
			if (translated !== undefined && synonym) {
				askedScore += declaredValue;
				if (term === undefined) askedCovered += askedWeight;
			}
			if (translated === undefined && best === 0 && intentValue > 0) {
				intentCovered += askedWeight;
				matchedTerms.push(said);
				matchedFields.add('intents');
			}
			if (best > 0 && field) {
				if (synonym)
					viaSynonym.push({
						said,
						matched: synonym.words.join(' '),
						phrase: synonym.phrase,
						concept: synonym.concept,
						label: synonym.label,
					});
				score += best;
				covered += weight;
				// Through the lexicon, only a stand-in that IS one of the record's phrases counts as its own naming
				// of the request: "registration" is not "client registration", and a related term never counts.
				const within = (words: Set<string>, phrases: Set<string>) =>
					synonym
						? standsIn(synonym) && phrases.has(synonym.words.join(' '))
						: matchedTerm !== undefined && words.has(matchedTerm);
				if (within(index.own[position], index.ownPhrases[position])) ownCovered += weight;
				if (within(index.structured[position], index.structuredPhrases[position])) structuredCovered += weight;
				matchedTerms.push(said);
				matchedFields.add(field);
			}
		}
		let declares = score > 0;
		const spentTerms = new Set<string>();
		for (const { said, terms: english, weight } of translated ?? []) {
			let value = 0;
			let field: string | undefined;
			let used = '';
			for (const term of english) {
				if (spentTerms.has(term)) continue;
				const hit = terms.get(term);
				const declaredValue = (hit?.weight ?? 0) * index.askedIdf(term);
				const intentValue = index.intents[position].has(term) ? INTENT_WEIGHT * index.askedIdf(term) : 0;
				if (Math.max(declaredValue, intentValue) <= value) continue;
				value = Math.max(declaredValue, intentValue);
				field = hit?.field ?? 'intents';
				used = term;
			}
			if (field === undefined) continue;
			spentTerms.add(used);
			askedScore += value;
			askedCovered += weight;
			if (field === 'intents') intentCovered += weight;
			else declares = true;
			if (!matchedTerms.includes(said)) matchedTerms.push(said);
			matchedFields.add(field);
		}
		const asked =
			translated ??
			queryTerms.map(({ term, askedWeight }) => ({ terms: term === undefined ? [] : [term], weight: askedWeight }));
		askedScore += Math.max(
			0,
			...index.intentPhrases[position].map((phrase) => {
				const together = asked.filter(({ terms }) => terms.some((term) => phrase.has(term)));
				return together.length > 1 ? together.reduce((sum, { weight }) => sum + weight, 0) : 0;
			}),
		);
		const strength = strengthOf((askedCovered - (1 - INTENT_EVIDENCE_SHARE) * intentCovered) / askedQueryWeight);
		const strayWord = !declares && strength === 'weak';
		if (askedScore === 0 || strayWord) return;
		const declaredCoverage = queryWeight > 0 ? covered / queryWeight : 0;
		const coverage = askedCovered / askedQueryWeight;
		const title = pattern.title.toLowerCase();
		// An exact identifier or title is a lookup, not a search: it ranks first regardless of score.
		const exact = pattern.id === asId || title === phrase;
		const titlePhrase = !exact && phrase.length > 3 && title.includes(phrase);
		results.push({
			pattern,
			score: askedScore * coverage * (titlePhrase ? 1.5 : 1),
			declaredScore: score * declaredCoverage * (titlePhrase ? 1.5 : 1),
			matchedTerms,
			matchedFields: [...matchedFields],
			coverage,
			ownCoverage: queryWeight > 0 ? ownCovered / queryWeight : 0,
			structuredCoverage: queryWeight > 0 ? structuredCovered / queryWeight : 0,
			strength: exact ? 'strong' : strength,
			declaredStrength: exact ? 'strong' : strengthOf(declaredCoverage),
			viaSynonym,
			exact,
		});
	});
	// Tier breaks exact score ties only (deep before light) — a deep card that
	// LOSES to its own index row on score is a curation defect to fix in the data.
	const tierRank = (p: PatternRecord) => (p.tier === 'deep' ? 0 : 1);
	return results
		.sort(
			(a, b) =>
				Number(b.exact) - Number(a.exact) ||
				b.score - a.score ||
				tierRank(a.pattern) - tierRank(b.pattern) ||
				a.pattern.id.localeCompare(b.pattern.id),
		)
		.map(({ exact: _exact, ...hit }) => hit);
}
