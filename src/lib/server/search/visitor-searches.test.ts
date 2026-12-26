import { describe, expect, it } from 'vitest';
import type { Locale } from '#lib/i18n/index.ts';
import { match } from '#lib/search/match.ts';
import { SEARCH_GROUP_ORDER, searchGroupOf } from '#lib/search/types.ts';
import { searchDocs } from './adapters/docs';
import { EVERYDAY_WORDS } from './everyday-words';
import { buildSearchIndex } from './query';

function listed(query: string, locale: Locale = 'en'): string[] {
	const byDestination = new Map(
		[...match(buildSearchIndex(locale), query, 24), ...searchDocs(query, locale)].map((result) => [
			result.path + (result.anchor ?? ''),
			result,
		]),
	);
	const results = [...byDestination.values()];
	return SEARCH_GROUP_ORDER.flatMap((group) => results.filter((result) => searchGroupOf(result) === group)).map(
		({ path, anchor }) => path + (anchor ?? ''),
	);
}

describe('what a visitor types', () => {
	it.each([
		['login', ['/auth/login', '/showcases/auth/authn']],
		['sign-in', ['/auth/login']],
		['button', ['/showcases/ui/components/primitives']],
		['what is velociraptor', ['/']],
		['how to start', ['/']],
		['color', ['/showcases/ui/tokens#tok-colors']],
		['toast', ['/showcases/shell/toasts']],
		['excel', ['/workflows/excel-with-ai']],
		['upload', ['/showcases/db/storage/transfer']],
		['dark mode', ['/showcases/shell/style']],
		['checkout', ['/showcases/payment-walkthrough']],
	])('%s lists the page it means among the first two', (query, expected) => {
		expect(listed(query).slice(0, 2)).toEqual(expect.arrayContaining(expected));
	});

	it('works in the language of the page, and in English there too', () => {
		expect(listed('Schaltfläche', 'de')[0]).toBe('/showcases/ui/components/primitives');
		expect(listed('кнопка', 'ru')[0]).toBe('/showcases/ui/components/primitives');
		expect(listed('button', 'de')[0]).toBe('/showcases/ui/components/primitives');
	});

	it('lists pages and showcases before patterns, and patterns before other docs', () => {
		const groups = match(buildSearchIndex('en'), 'toast', 24).map(searchGroupOf);
		expect(groups).toEqual(expect.arrayContaining(['showcase', 'pattern', 'doc']));
		expect(SEARCH_GROUP_ORDER.indexOf('pattern')).toBeGreaterThan(SEARCH_GROUP_ORDER.indexOf('showcase'));
		expect(SEARCH_GROUP_ORDER.indexOf('pattern')).toBeLessThan(SEARCH_GROUP_ORDER.indexOf('doc'));
	});

	it('lists an address once, also when the menu and the showcases both name it', () => {
		const paths = match(buildSearchIndex('en'), 'payment', 24).map(({ path, anchor }) => path + (anchor ?? ''));
		expect(new Set(paths).size).toBe(paths.length);
	});

	it('gives everyday words to addresses the search holds', () => {
		const paths = new Set(buildSearchIndex('en').map(({ path }) => path));
		expect(Object.keys(EVERYDAY_WORDS).filter((path) => !paths.has(path))).toEqual([]);
	});
});

describe('working papers', () => {
	it('are not found, by the name of a stage or by an audit', () => {
		expect(listed('stage-8')).toEqual([]);
		for (const query of ['slice', 'inventory', 'audit', 'remediation register', 'release runbook'])
			expect(
				listed(query).filter((path) => /slice-|stage-\d|mcp-evolution|ontology-engineering|inventory$/.test(path)),
			).toEqual([]);
	});
});
