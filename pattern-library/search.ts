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
 * `pattern-library/bench/` holds the relevance sets this was measured against.
 */

import lexiconJson from './lexicon.json';
import { discoveryGroups, type Lexicon } from './lexicon.ts';
import type { PatternRecord } from './schema.ts';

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
function stem(token: string): string {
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
 * Technical synonyms: groups of phrases naming one engineering concept — the Domain Lexicon's
 * discovery projection (`discoveryGroups` over `lexicon.json`, unchanged from Slice 4.1 until the
 * resolver is integrated in LE-3). When a request contains a member phrase, the terms of every other
 * member become alternatives for the request's terms of that phrase — "throttle" may match a record
 * that says "rate limit". A synonym widens what matches; it never names a record, and the hit says
 * it came through one.
 */

export interface SynonymUse {
	/** The request's phrase, as stems. */
	said: string[];
	/**
	 * The group's other phrases, as stems. A record matches one only with EVERY word of it, and only
	 * phrases the request does not already say count: "rate limiting" may be matched by a record's
	 * "throttle", never by its unrelated "request".
	 */
	means: string[][];
}

/** Every word, stopwords included, stem-folded: phrases are matched on this, so "sign up" is not "sign". */
const rawTerms = (text: string) =>
	text
		.toLowerCase()
		.replace(/(?<=[a-z0-9])\+(?=[a-z0-9])/g, 'plus')
		.split(/[^a-z0-9]+/)
		.filter((token) => token.length > 0)
		.map(stem);

const SYNONYM_PHRASES: { raw: string[]; terms: string[] }[][] = discoveryGroups(lexiconJson as Lexicon).map((group) =>
	group.map((phrase) => ({ raw: rawTerms(phrase), terms: patternTerms(phrase) })),
);

/** Which synonym groups a request uses (whole phrases, word for word), and which of its terms each covers. */
export function synonymsOf(request: string): Map<string, SynonymUse[]> {
	const said = rawTerms(request);
	const byTerm = new Map<string, SynonymUse[]>();
	const inRequest = (member: { raw: string[] }) =>
		member.raw.length > 0 && said.some((_, start) => member.raw.every((term, offset) => said[start + offset] === term));
	for (const group of SYNONYM_PHRASES) {
		const present = group.filter(inRequest);
		for (const member of present) {
			if (member.terms.length === 0) continue;
			// A phrase that loses a word to the stopword list ("sign up" → "sign") would match the wrong
			// concept as an alternative; it can be recognized in a request, never stand in for one. A
			// phrase the request already says adds nothing.
			const means = group
				.filter((other) => !present.includes(other) && other.terms.length === other.raw.length)
				.map((other) => other.terms);
			if (means.length === 0) continue;
			const use = { said: member.terms, means };
			for (const term of member.terms) byTerm.set(term, [...(byTerm.get(term) ?? []), use]);
		}
	}
	return byTerm;
}

/** Below this share of the query matched, a hit is an incidental overlap, not an answer. */
const STRONG_COVERAGE = 0.6;
const PARTIAL_COVERAGE = 0.35;
/** A synonym phrase counts for less than the request's own word: it is evidence one step removed. */
const SYNONYM_DISCOUNT = 0.8;
/** A query term this long may also match as a prefix ("virtual" → "virtualized"), at half weight. */
const MIN_PREFIX_LENGTH = 4;

export type MatchStrength = 'strong' | 'partial' | 'weak';

export interface Scored {
	pattern: PatternRecord;
	score: number;
	/** The query's own words that matched, as typed (before suffix folding). */
	matchedTerms: string[];
	matchedFields: string[];
	/** IDF-weighted share of the query that matched, 0-1. */
	coverage: number;
	strength: MatchStrength;
	/**
	 * IDF-weighted share of the query found in the record's OWN naming fields — id, title, declared
	 * capabilities — rather than in its description or keywords (0-1).
	 */
	ownCoverage: number;
	/** The same share over the naming fields plus keywords: what is NOT only in the description. */
	structuredCoverage: number;
	/** Query terms that matched only through a technical synonym, with the term they matched. */
	viaSynonym: { said: string; matched: string }[];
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
	idf: (term: string) => number;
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
	const own = patterns.map(
		(pattern) =>
			new Set(
				[
					pattern.id.startsWith(`${pattern.category}-`) ? pattern.id.slice(pattern.category.length + 1) : pattern.id,
					pattern.title,
					...pattern.capabilities,
				].flatMap(patternTerms),
			),
	);
	const structured = patterns.map(
		(pattern, position) => new Set([...own[position], ...pattern.keywords.flatMap(patternTerms)]),
	);
	const documentFrequency = new Map<string, number>();
	for (const map of terms) {
		for (const term of map.keys()) documentFrequency.set(term, (documentFrequency.get(term) ?? 0) + 1);
	}
	const total = patterns.length;
	const index: SearchIndex = {
		terms,
		own,
		structured,
		// BM25's IDF with Lucene's +1 inside the log: never negative, even for a term in every record.
		idf: (term) => {
			const df = documentFrequency.get(term) ?? 0;
			return Math.log(1 + (total - df + 0.5) / (df + 0.5));
		},
		vocabulary: [...documentFrequency.keys()].sort(),
	};
	indexes.set(patterns, index);
	return index;
}

function strengthOf(coverage: number): MatchStrength {
	if (coverage >= STRONG_COVERAGE) return 'strong';
	return coverage >= PARTIAL_COVERAGE ? 'partial' : 'weak';
}

/**
 * Rank `patterns` (the corpus — pass the whole registry and filter the result, so IDF and the
 * cached index stay stable) for `query`. Records that match nothing are absent.
 */
export function scorePatterns(query: string, patterns: readonly PatternRecord[]): Scored[] {
	const typed = tokenizePatternQuery(query);
	const byStem = new Map<string, string>();
	for (const token of typed) if (!byStem.has(stem(token))) byStem.set(stem(token), token);
	if (byStem.size === 0) return [];
	const index = indexOf(patterns);
	const synonyms = synonymsOf(query);
	const queryTerms = [...byStem.keys()].map((term) => ({
		term,
		prefixes: term.length >= MIN_PREFIX_LENGTH ? index.vocabulary.filter((v) => v !== term && v.startsWith(term)) : [],
		// A phrase of n words matched by one synonym is one concept: each word earns 1/n of its weight.
		alternatives: (synonyms.get(term) ?? []).flatMap((use) =>
			use.means.map((words) => ({ words, share: 1 / use.said.length })),
		),
	}));
	const queryWeight = queryTerms.reduce((sum, { term }) => sum + index.idf(term), 0);
	const phrase = query.trim().toLowerCase();
	const asId = phrase.replace(/\s+/g, '-');
	const results: Array<Scored & { exact: boolean }> = [];
	patterns.forEach((pattern, position) => {
		const terms = index.terms[position];
		let score = 0;
		let covered = 0;
		let ownCovered = 0;
		let structuredCovered = 0;
		const matchedTerms: string[] = [];
		const matchedFields = new Set<string>();
		const viaSynonym: Scored['viaSynonym'] = [];
		for (const { term, prefixes, alternatives } of queryTerms) {
			const exact = terms.get(term);
			let best = exact ? exact.weight * index.idf(term) : 0;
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
			let synonym: string[] | undefined;
			if (best === 0) {
				// Only when the term itself does not match: a whole synonym phrase the record uses stands in
				// for the word, discounted below a direct match and never above the word's own weight.
				for (const { words, share } of alternatives) {
					// One phrase of the record stands in for one concept of the request, not for several.
					if (viaSynonym.some((use) => use.matched === words.join(' '))) continue;
					// …and only through what the record declares (name, capabilities, keywords): a synonym
					// bridges vocabulary to a record's own terms, never to a passing mention in its prose.
					if (!words.every((word) => index.structured[position].has(word))) continue;
					const hits = words.map((word) => terms.get(word));
					if (hits.some((hit) => hit === undefined)) continue;
					const weakest = hits.reduce((low, hit) => (hit && low && hit.weight < low.weight ? hit : low), hits[0]);
					const weight = SYNONYM_DISCOUNT * share * (weakest?.weight ?? 0) * index.idf(term);
					if (weakest && weight > best) {
						best = weight;
						field = weakest.field;
						synonym = words;
					}
				}
			}
			if (best > 0 && field) {
				if (synonym) viaSynonym.push({ said: byStem.get(term) ?? term, matched: synonym.join(' ') });
				score += best;
				covered += index.idf(term);
				const within = (set: Set<string>) =>
					synonym ? synonym.every((word) => set.has(word)) : matchedTerm !== undefined && set.has(matchedTerm);
				if (within(index.own[position])) ownCovered += index.idf(term);
				if (within(index.structured[position])) structuredCovered += index.idf(term);
				matchedTerms.push(byStem.get(term) ?? term);
				matchedFields.add(field);
			}
		}
		if (score === 0) return;
		const coverage = covered / queryWeight;
		const title = pattern.title.toLowerCase();
		// An exact identifier or title is a lookup, not a search: it ranks first regardless of score.
		const exact = pattern.id === asId || title === phrase;
		const titlePhrase = !exact && phrase.length > 3 && title.includes(phrase);
		results.push({
			pattern,
			score: score * coverage * (titlePhrase ? 1.5 : 1),
			matchedTerms,
			matchedFields: [...matchedFields],
			coverage,
			ownCoverage: ownCovered / queryWeight,
			structuredCoverage: structuredCovered / queryWeight,
			strength: exact ? 'strong' : strengthOf(coverage),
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
