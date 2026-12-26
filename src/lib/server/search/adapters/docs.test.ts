import { describe, expect, it } from 'vitest';
import { extractSnippet, scoreRecords, tokenize } from '#lib/search/match.ts';
import type { SearchRecord } from '#lib/search/types.ts';
import { docCorpus, recordsContainingEveryToken, searchDocs, toDocCorpus } from './docs';

const QUERIES = [
	'search',
	'auth',
	'cost efficient design',
	'svelte runes state',
	'ts_headline',
	'rate limit',
	'pattern',
	'a',
	'xyzzy',
	'Größe',
	'ΟΔΟΣ',
	'сервер',
	'C++ / SQL?',
	'MCP',
	'',
];

function tokensOfOneFieldOnly(): string[] {
	const found = new Set<string>();
	for (const record of docCorpus().records) {
		const body = (record.body ?? '').toLowerCase();
		const fields = [record.title, (record.keywords ?? []).join(' '), record.breadcrumb.join(' ')].map((field) =>
			field.toLowerCase(),
		);
		fields.forEach((field, index) => {
			for (const token of tokenize(field)) {
				const elsewhere = fields.some((other, otherIndex) => otherIndex !== index && other.includes(token));
				if (!elsewhere && !body.includes(token)) found.add(token);
			}
		});
	}
	return [...found];
}

function unfilteredSearch(query: string) {
	return scoreRecords(docCorpus().records, query).map(({ record, score }) => ({
		id: record.id,
		score,
		...extractSnippet(record.body ?? '', query),
	}));
}

const SAMPLED_TOKENS = 40;
const sampleOf = (tokens: readonly string[]) =>
	tokens.filter((_, index) => index % Math.ceil(tokens.length / SAMPLED_TOKENS) === 0);

describe('searchDocs scores only the documents that contain every query token', () => {
	it('returns exactly what scoring the whole corpus returns', () => {
		const everything = docCorpus().records.length;
		const outsideTheBody = tokensOfOneFieldOnly();
		expect(outsideTheBody.length).toBeGreaterThan(10);
		for (const query of [...QUERIES, ...sampleOf(outsideTheBody)]) {
			const unfiltered = unfilteredSearch(query);
			for (const limit of [8, 50, everything]) {
				const filtered = searchDocs(query, 'en', limit).map(({ id, score, snippet, highlight }) => ({
					id,
					score,
					snippet,
					highlight,
				}));
				expect(filtered, `${query} @ ${limit}`).toEqual(unfiltered.slice(0, limit));
			}
		}
	});

	it('keeps the fallback badge and score for another locale', () => {
		const native = searchDocs('cost efficient design', 'en', 50);
		const fallback = searchDocs('cost efficient design', 'de', 50);
		expect(fallback.map((hit) => hit.id)).toEqual(native.map((hit) => hit.id));
		expect(fallback.every((hit) => hit.badge === 'en-fallback' && hit.locale === 'de')).toBe(true);
	});
});

function record(id: string, fields: Partial<SearchRecord>): SearchRecord {
	return {
		id,
		surface: 'doc',
		locale: 'en',
		localeFallback: false,
		title: '',
		icon: 'i-lucide-book-open',
		path: `/docs/${id}`,
		anchor: null,
		breadcrumb: ['Docs'],
		authScope: 'public',
		...fields,
	};
}

describe('the token filter in front of the scorer', () => {
	const records = [
		record('title', { title: 'Quokka Gateway', body: 'nothing here' }),
		record('keyword', { title: 'Plain', keywords: ['Wombat sizing guide'], body: 'nothing here' }),
		record('breadcrumb', { title: 'Plain', breadcrumb: ['Docs', 'Numbat Layer'], body: 'nothing here' }),
		record('body', { title: 'Plain', body: 'The Platypus body text' }),
		record('sigma', { title: 'ΟΔΟΣ', body: 'ΟΔΟΣ ΟΔΟΣ' }),
		record('split', { title: 'quo', breadcrumb: [], body: 'kka' }),
		record('empty', { title: 'Plain' }),
	];
	const corpus = toDocCorpus(records);

	it('keeps every record the scorer matches and passes no other', () => {
		const queries = [
			'quokka',
			'gate',
			'wombat',
			'sizing',
			'numbat',
			'layer',
			'docs',
			'platypus',
			'οδος',
			'ΟΔΟΣ',
			'quokka',
			'plain here',
			'quo kka',
			'absent',
		];
		for (const query of queries) {
			const kept = recordsContainingEveryToken(corpus, query);
			const scored = scoreRecords(records, query).map(({ record }) => record);
			expect(new Set(kept), query).toEqual(new Set(scored));
			expect(scoreRecords(kept, query), query).toEqual(scoreRecords(records, query));
		}
	});

	it('leaves a query without tokens to the scorer, which matches nothing', () => {
		expect(scoreRecords(recordsContainingEveryToken(corpus, ' -- '), ' -- ')).toEqual([]);
	});
});
