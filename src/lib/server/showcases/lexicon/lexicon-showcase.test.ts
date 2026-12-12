import { describe, expect, it } from 'vitest';
import { locales } from '#lib/i18n/index.ts';
import { PATTERNS } from '#lib/server/patterns/index.ts';
import { lexiconReader } from '#lib/showcases/lexicon/lexicon-reader.ts';
import holdout from '#patterns/bench/lexicon-holdout.json';
import lexiconJson from '#patterns/lexicon.json';
import type { Lexicon } from '#patterns/lexicon.ts';
import { lexicalResolution } from '#patterns/search.ts';
import { LEXICON_EXAMPLES, lexiconRegistryView, lexiconShowcase } from './index.ts';

const lexicon = lexiconJson as unknown as Lexicon;

const requests = [
	...LEXICON_EXAMPLES.map((example) => example.request),
	...holdout.requests.map((entry) => entry.request),
];

describe('lexicon showcase', () => {
	it('reads every request exactly as pattern discovery does, from the lexicon file and the page’s registry view', () => {
		const read = lexiconReader(
			JSON.parse(JSON.stringify(lexicon)),
			JSON.parse(JSON.stringify(lexiconRegistryView(lexicon))),
		);
		for (const request of requests) expect(read(request, []), request).toEqual(lexicalResolution(request, PATTERNS));
		expect(read('object storage', ['databases'])).toEqual(lexicalResolution('object storage', PATTERNS, ['databases']));
	});

	it('carries only the registry fields the resolver reads, in a bounded page payload', () => {
		const view = lexiconRegistryView(lexicon);
		for (const record of view.patterns)
			expect(Object.keys(record).sort()).toEqual(['capabilities', 'category', 'id', 'title']);
		expect(JSON.stringify(view).length).toBeLessThan(24 * 1024);
		expect(JSON.stringify(lexiconShowcase('en')).length).toBeLessThan(40 * 1024);
	});

	it('shows every outcome among its examples', () => {
		const { examples } = lexiconShowcase('en');
		const statuses = new Set(examples.map((example) => example.reading.status));
		expect([...statuses].sort()).toEqual(['ambiguous', 'insufficient', 'resolved', 'unmatched']);
		const spans = examples.flatMap((example) => ('spans' in example.reading ? example.reading.spans : []));
		expect(spans.some((span) => span.negated)).toBe(true);
		expect(spans.some((span) => span.declaredAmbiguity)).toBe(true);
		expect(spans.some((span) => span.outcome === 'exact')).toBe(true);
		expect(spans.some((span) => span.outcome === 'contextual')).toBe(true);
		const languages = new Set(spans.flatMap((span) => span.candidates.map((candidate) => candidate.lang)));
		expect([...languages].sort()).toEqual(['de', 'en', 'ru']);
	});

	it('names every concept its examples show, in every locale', () => {
		for (const locale of locales) {
			const { copy, examples, names } = lexiconShowcase(locale);
			expect(Object.values(copy).every((text) => text.trim().length > 0)).toBe(true);
			for (const example of examples)
				for (const span of 'spans' in example.reading ? example.reading.spans : [])
					for (const candidate of span.candidates)
						if (candidate.target.kind === 'record' || candidate.target.kind === 'need')
							expect(names[`${candidate.target.kind}:${candidate.target.id}`]).toBeTruthy();
		}
	});
});
