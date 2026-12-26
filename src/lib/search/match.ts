/**
 * Pure, client-safe lexical matcher for the Lane-A static index and the
 * server-side doc corpus. No I/O, no `#lib/server` import, no dependencies —
 * scoped to a few hundred small records, so a hand-rolled token scorer is
 * ample and avoids shipping a search library.
 */
import type { SearchRecord, SearchResult, SearchSurface } from './types';

/** Lowercase, Unicode-aware tokenization (keeps Cyrillic / accented letters). */
export function tokenize(input: string): string[] {
	const matched = input.toLowerCase().match(/[\p{L}\p{N}]+/gu);
	return matched ?? [];
}

/** Words of a question that name nothing: "what is velociraptor" asks for "velociraptor". */
const QUESTION_WORDS = new Set(
	(
		'what is are how to do does can i the a an of my ' +
		'was ist sind wie kann ich man der die das ein eine mein ' +
		'что такое как это мне мой'
	).split(' '),
);

/** The words of a query that a record has to contain; a query of question words alone keeps them all. */
export function queryTokens(query: string): string[] {
	const tokens = tokenize(query);
	const named = tokens.filter((token) => !QUESTION_WORDS.has(token));
	return named.length > 0 ? named : tokens;
}

const HYPHENATED = /[\p{L}\p{N}]+(?:-[\p{L}\p{N}]+)+/gu;

/** A hyphenated word of a query is one term: "sign-in" finds "sign in" and "signin", never "in" beside "sign". */
function hyphenatedTerms(query: string): RegExp[] {
	return (query.toLowerCase().match(HYPHENATED) ?? []).map(
		(term) => new RegExp(`(?<![\\p{L}\\p{N}])${term.replaceAll('-', '[^\\p{L}\\p{N}]{0,3}')}(?!\\p{N})`, 'u'),
	);
}

/** What a visitor looks for first: a page to open, then a demo, then text about it. */
const SURFACE_WEIGHT: Record<SearchSurface, number> = { page: 1.5, showcase: 1.4, section: 1.2, doc: 1, blog: 1 };

interface Scored {
	record: SearchRecord;
	score: number;
}

/**
 * Score every record against the query with AND semantics — each query token
 * must appear somewhere (title, keywords, breadcrumb, or body) or the record is
 * dropped. Returns matches sorted by descending score.
 */
export function scoreRecords(records: SearchRecord[], query: string): Scored[] {
	const tokens = queryTokens(query);
	if (tokens.length === 0) return [];
	const raw = query.trim().toLowerCase();
	const terms = hyphenatedTerms(query);

	const out: Scored[] = [];
	for (const record of records) {
		const titleLc = record.title.toLowerCase();
		const titleTokens = tokenize(record.title);
		const keywordTokens = record.keywords ? record.keywords.flatMap(tokenize) : [];
		const breadcrumbLc = record.breadcrumb.join(' ').toLowerCase();
		const bodyLc = record.body ? record.body.toLowerCase() : '';

		let score = 0;
		let allMatched = true;
		for (const qt of tokens) {
			let tokenScore = 0;
			if (titleTokens.includes(qt)) tokenScore = 10;
			else if (titleTokens.some((t) => t.startsWith(qt))) tokenScore = 6;
			else if (titleLc.includes(qt)) tokenScore = 3;
			else if (keywordTokens.includes(qt)) tokenScore = 5;
			else if (keywordTokens.some((t) => t.startsWith(qt))) tokenScore = 3;
			else if (breadcrumbLc.includes(qt)) tokenScore = 2;
			else if (bodyLc.includes(qt)) tokenScore = 1;

			if (tokenScore === 0) {
				allMatched = false;
				break;
			}
			score += tokenScore;
		}
		if (!allMatched) continue;
		if (terms.length > 0) {
			const text = [titleLc, ...(record.keywords ?? []), breadcrumbLc, bodyLc].join('\n').toLowerCase();
			if (!terms.every((term) => term.test(text))) continue;
		}

		// Whole-phrase title hit is a strong signal.
		if (raw.length > 0 && titleLc.includes(raw)) score += 5;
		// EN content shown to a de/ru user ranks slightly below native matches.
		if (record.localeFallback) score *= 0.85;
		score *= SURFACE_WEIGHT[record.surface];

		out.push({ record, score });
	}

	return out.sort((a, b) => b.score - a.score);
}

export function toResult(
	record: SearchRecord,
	score: number,
	extra?: { snippet: string | null; highlight: [number, number][] },
): SearchResult {
	return {
		id: record.id,
		surface: record.surface,
		title: record.title,
		icon: record.icon,
		path: record.path,
		anchor: record.anchor,
		breadcrumb: record.breadcrumb,
		snippet: extra?.snippet ?? null,
		highlight: extra?.highlight ?? [],
		locale: record.locale,
		badge: record.localeFallback ? 'en-fallback' : null,
		score,
	};
}

/** Lane-A entry point: title/keyword/breadcrumb matching, no snippets; each address once, at its best rank. */
export function match(records: SearchRecord[], query: string, limit = 20): SearchResult[] {
	const listed = new Set<string>();
	return scoreRecords(records, query)
		.filter(({ record }) => {
			const address = record.path + (record.anchor ?? '');
			if (listed.has(address)) return false;
			listed.add(address);
			return true;
		})
		.slice(0, limit)
		.map(({ record, score }) => toResult(record, score));
}

/**
 * Build a plain-text excerpt around the first query-token hit in `body`, with
 * `[start,end]` highlight ranges (relative to the returned snippet). HTML-free —
 * the client renders the ranges with `<mark>`, never `{@html}`.
 */
export function extractSnippet(
	body: string,
	query: string,
	radius = 80,
): { snippet: string | null; highlight: [number, number][] } {
	const tokens = queryTokens(query);
	if (tokens.length === 0 || body.length === 0) return { snippet: null, highlight: [] };

	const bodyLc = body.toLowerCase();
	let hit = -1;
	let hitToken = '';
	for (const qt of tokens) {
		const idx = bodyLc.indexOf(qt);
		if (idx !== -1 && (hit === -1 || idx < hit)) {
			hit = idx;
			hitToken = qt;
		}
	}
	if (hit === -1) return { snippet: null, highlight: [] };

	let start = Math.max(0, hit - radius);
	let end = Math.min(body.length, hit + hitToken.length + radius);
	while (start > 0 && /[\p{L}\p{N}]/u.test(body[start - 1])) start--;
	while (end < body.length && /[\p{L}\p{N}]/u.test(body[end])) end++;

	let snippet = body.slice(start, end).trim();
	const prefix = start > 0 ? '… ' : '';
	const suffix = end < body.length ? ' …' : '';
	snippet = prefix + snippet + suffix;

	const snippetLc = snippet.toLowerCase();
	const highlight: [number, number][] = [];
	for (const qt of tokens) {
		let from = 0;
		let at = snippetLc.indexOf(qt, from);
		while (at !== -1) {
			highlight.push([at, at + qt.length]);
			from = at + qt.length;
			at = snippetLc.indexOf(qt, from);
		}
	}
	highlight.sort((a, b) => a[0] - b[0]);

	return { snippet, highlight };
}
