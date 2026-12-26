import { describe, expect, it } from 'vitest';
import { locales } from '#lib/i18n/index.ts';
import { PATTERN_BY_ID } from '#lib/server/patterns/index.ts';
import { HEAD_COPY, showcaseSummary } from '#lib/server/showcases/head-copy/index.ts';
import { showcases } from '#lib/showcases/catalog/registry.ts';
import { PATTERN_OF_PAGE, showcaseHead } from './showcase-head';

const FULL_SCREEN_PAGES = ['/showcases/desk'];

const registeredPages = showcases
	.flatMap((card) =>
		card.sublinks
			? card.sublinks.flatMap((sublink) => sublink.children?.map(({ href }) => href) ?? [sublink.href])
			: [card.href],
	)
	.filter((path) => !FULL_SCREEN_PAGES.includes(path));

const headOf = (path: string, locale: (typeof locales)[number]) => {
	const head = showcaseHead(path, locale);
	if (!head) throw new Error(`No head for ${path} in ${locale}`);
	return head;
};

describe.each(locales)('showcase heads in %s', (locale) => {
	const pages = Object.keys(HEAD_COPY[locale]);
	const heads = pages.map((path) => ({ path, head: headOf(path, locale) }));

	it('covers every page of the showcase tree', () => {
		expect(registeredPages.filter((path) => !pages.includes(path))).toEqual([]);
	});

	it('covers the same pages as English', () => {
		expect(pages).toEqual(Object.keys(HEAD_COPY.en));
	});

	it('says what is seen, when it is useful and what to try first', () => {
		expect(
			heads.filter(({ head }) => [head.title, head.see, head.use, head.first].some((text) => !text.trim())),
		).toEqual([]);
	});

	it('gives every page its own title, on the page and in the browser tab', () => {
		const repeated = (titles: string[]) => titles.filter((title, index) => titles.indexOf(title) !== index);
		expect(repeated(heads.map(({ head }) => head.title))).toEqual([]);
		expect(repeated(pages.map((path) => showcaseSummary(path, locale)?.title ?? ''))).toEqual([]);
	});

	it('ends the breadcrumb with the page title under its full group names', () => {
		for (const { path, head } of heads) {
			expect(head.breadcrumbs.at(-1), path).toEqual({ label: head.title });
			expect(new Set(head.breadcrumbs.map(({ label }) => label)).size, path).toBe(head.breadcrumbs.length);
		}
	});

	it('shows two rows of tabs at most', () => {
		expect(heads.filter(({ head }) => head.tabRows.length > 2).map(({ path }) => path)).toEqual([]);
	});

	it('never shows the same document name twice', () => {
		expect(
			heads
				.filter(({ head }) => new Set(head.docs.map(({ label }) => label)).size !== head.docs.length)
				.map(({ path }) => path),
		).toEqual([]);
	});
});

describe('patterns behind showcases', () => {
	it('names existing records', () => {
		expect(Object.values(PATTERN_OF_PAGE).filter((id) => !PATTERN_BY_ID.has(id))).toEqual([]);
	});
});

describe('showcaseHead', () => {
	it('places a nested page under its group and section', () => {
		const head = headOf('/showcases/forms/patterns/wizard', 'en');
		expect(head.breadcrumbs.map(({ label }) => label)).toEqual([
			'Home',
			'Showcases',
			'Forms',
			'Patterns',
			'Wizard form',
		]);
		expect(head.tabRows).toHaveLength(2);
		expect(showcaseSummary('/showcases/forms/patterns/wizard', 'en')?.title).toBe('Wizard form - Forms');
	});

	it('gives a page below a described one the head of its ancestor', () => {
		expect(headOf('/showcases/3d/product-browser/compressor', 'en').title).toBe('3D Product Browser');
	});

	it('has none for the showcase index', () => {
		expect(showcaseHead('/showcases', 'en')).toBeNull();
	});
});
