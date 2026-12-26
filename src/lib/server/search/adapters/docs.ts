/**
 * Docs adapter — indexes the build-time markdown corpus.
 *
 * The static shard gets title + description records (no bodies, to stay small).
 * The server lane scans the FULL body in-memory (the docs are already eager-globbed
 * into the server bundle), so full-text doc search costs no DB round-trip and is
 * always fresh on deploy. Lowercased match text is derived once per instance; only
 * documents containing every query token reach the scorer.
 *
 * Docs are English-only; for de/ru they surface as `localeFallback`
 * records. The corpus is built once (EN) and stamped with the request locale.
 */

import type { Locale } from '#lib/i18n/index.ts';
import { extractSnippet, queryTokens, scoreRecords, toResult } from '#lib/search/match.ts';
import { searchRecordId } from '#lib/search/resource-key.ts';
import type { SearchRecord, SearchResult } from '#lib/search/types.ts';
import { getManifest, getRawMarkdown } from '#lib/server/docs/manifest.ts';

const SECTION_LABEL: Record<string, string> = {
	foundation: 'Foundation',
	blueprint: 'Blueprint',
	stack: 'Stack',
	'pattern-library': 'Pattern Library',
};

/** Strip frontmatter + common markdown syntax down to searchable plain text. */
function markdownToText(raw: string): string {
	let text = raw;
	if (text.startsWith('---\n')) {
		const end = text.indexOf('\n---', 4);
		if (end !== -1) text = text.slice(end + 4);
	}
	text = text
		.replace(/```[\s\S]*?```/g, ' ') // fenced code blocks
		.replace(/`([^`]+)`/g, '$1') // inline code
		.replace(/!\[[^\]]*\]\([^)]*\)/g, ' ') // images
		.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1') // links → text
		.replace(/<[^>]+>/g, ' ') // html tags
		.replace(/^[#>\-*+\s]+/gm, ' ') // heading / quote / list markers
		.replace(/[*_~]/g, '') // emphasis
		.replace(/\|/g, ' ') // table pipes
		.replace(/\s+/g, ' ')
		.trim();
	return text;
}

interface DocCorpus {
	records: SearchRecord[];
	matchTexts: string[];
}

let corpusCache: DocCorpus | null = null;

function matchText(record: SearchRecord): string {
	return [
		record.title.toLowerCase(),
		...(record.keywords ?? []).map((keyword) => keyword.toLowerCase()),
		record.breadcrumb.join(' ').toLowerCase(),
		record.body ? record.body.toLowerCase() : '',
	].join('\n');
}

export function toDocCorpus(records: SearchRecord[]): DocCorpus {
	return { records, matchTexts: records.map(matchText) };
}

/** EN corpus with full bodies, built once per server instance. */
export function docCorpus(): DocCorpus {
	if (corpusCache) return corpusCache;
	const manifest = getManifest();
	const records: SearchRecord[] = [];

	for (const section of ['foundation', 'blueprint', 'stack', 'pattern-library'] as const) {
		for (const entry of manifest[section]) {
			const raw = getRawMarkdown(entry.sourcePath) ?? '';
			const sub = entry.layer ?? entry.group;
			records.push({
				id: searchRecordId('doc', 'en', `/docs/${entry.section}/${entry.slug}`),
				surface: 'doc',
				locale: 'en',
				localeFallback: false,
				title: entry.title,
				icon: section === 'pattern-library' ? 'i-lucide-library' : 'i-lucide-book-open',
				path: `/docs/${entry.section}/${entry.slug}`,
				anchor: null,
				breadcrumb: ['Docs', SECTION_LABEL[section] ?? section, ...(sub ? [sub] : [])],
				keywords: entry.description ? [entry.description] : undefined,
				body: markdownToText(raw),
				authScope: 'public',
			});
		}
	}

	corpusCache = toDocCorpus(records);
	return corpusCache;
}

export function recordsContainingEveryToken(corpus: DocCorpus, query: string): SearchRecord[] {
	const tokens = queryTokens(query);
	return corpus.records.filter((_, index) => tokens.every((token) => corpus.matchTexts[index].includes(token)));
}

/** Static-shard records: title + description, NO body. */
export function docTitleRecords(locale: Locale): SearchRecord[] {
	const fallback = locale !== 'en';
	return docCorpus().records.map((r) => ({ ...r, locale, localeFallback: fallback, body: undefined }));
}

/** Server lane: full-body lexical search with snippets. */
export function searchDocs(query: string, locale: Locale, limit = 10): SearchResult[] {
	const fallback = locale !== 'en';
	return scoreRecords(recordsContainingEveryToken(docCorpus(), query), query)
		.slice(0, limit)
		.map(({ record, score }) => {
			const { snippet, highlight } = extractSnippet(record.body ?? '', query);
			const result = toResult(record, score, { snippet, highlight });
			return { ...result, locale, badge: fallback ? ('en-fallback' as const) : null };
		});
}
