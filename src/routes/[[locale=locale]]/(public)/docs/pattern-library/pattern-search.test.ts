import { describe, expect, it } from 'vitest';
import type { locales } from '#lib/i18n/index.ts';
import { buildCatalog, patternAreas } from '#lib/server/patterns/index.ts';
import { searchPatterns } from './pattern-search.ts';

const cards = (locale: (typeof locales)[number]) => patternAreas(buildCatalog(), locale).flatMap((area) => area.cards);

const found = (query: string, locale: (typeof locales)[number] = 'en') =>
	searchPatterns(cards(locale), query).map((card) => card.id);

describe('finding a pattern in the visitor’s own words', () => {
	it.each([
		['file upload', 'file-uploads'],
		['toast', 'toasts'],
		['colour theme', 'visitor-style-resolution'],
		['login without password', 'passwordless-auth'],
	])('"%s" lists %s among the first five', (query, id) => {
		expect(found(query).slice(0, 5)).toContain(id);
	});

	it('reads the words of the page’s language', () => {
		expect(found('Ratenbegrenzung', 'de')).toContain('rate-limiting');
	});

	it('lists everything without a query and nothing for an unknown word', () => {
		expect(found('  ')).toHaveLength(cards('en').length);
		expect(found('zzzz')).toEqual([]);
	});
});
