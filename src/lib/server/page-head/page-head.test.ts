import { describe, expect, it } from 'vitest';
import { HEAD_COPY } from '#lib/server/showcases/head-copy/index.ts';
import { withPageHead } from './page-head';

const shell = '<html><head><meta charset="utf-8" /></head><body data-x="1"><div></div></body></html>';
const drawn = (head: string, description: string) =>
	`<html><head><title>Page - v10r</title>${head}</head><body><header class="page-header  svelte-1"><h1>Page</h1><p class="description svelte-1">${description}</p></header></body></html>`;

const descriptionOf = (html: string) => /<meta name="description" content="([^"]*)"/.exec(html)?.[1];
const files = import.meta.glob('/src/routes/**/showcases/{ui,3d,desk}/**/+page.{svelte,ts}', {
	query: '?raw',
	import: 'default',
	eager: true,
}) as Record<string, string>;

describe('a page drawn only in the browser', () => {
	it('arrives with its title, a description and a sentence', () => {
		const html = withPageHead(shell, '/showcases/ui/tokens');
		expect(html).toContain('<title>Design values - UI Components - v10r</title>');
		expect(descriptionOf(html)).toMatch(/^The named colors, distances, c/);
		expect(html).toMatch(
			/<body data-x="1">\s*<noscript><h1>Design values - UI Components<\/h1><p>The named colors, di/,
		);
	});

	it('has words of its own at every address that turns server drawing off', () => {
		const paths = Object.keys(files)
			.filter((file) => file.endsWith('.svelte'))
			.filter((file) => !files[file.replace('.svelte', '.ts')]?.includes('ssr = true'))
			.map((file) => file.replace(/.*\(public\)/, '').replace('/+page.svelte', ''));
		expect(paths.length).toBeGreaterThan(18);
		const descriptions = [...paths, '/3d/view', '/showcases/supply/desk/eager', '/showcases/supply/desk/adaptive'].map(
			(path) => descriptionOf(withPageHead(shell, path)),
		);
		expect(descriptions).not.toContain(undefined);
		expect(new Set(descriptions).size).toBe(descriptions.length);
	});
});

describe('a page drawn on the server', () => {
	it('takes the description of its header', () => {
		expect(descriptionOf(withPageHead(drawn('', 'Posts &amp; "notes".'), '/blog'))).toBe(
			'Posts &amp; &quot;notes&quot;.',
		);
	});

	it('takes the first line of its showcase head, which draws no description', () => {
		const { title, see } = HEAD_COPY.en['/showcases/shell/toasts'];
		const html = withPageHead('<html><head><title>x</title></head><body></body></html>', '/showcases/shell/toasts');
		expect(title).toBeTruthy();
		expect(descriptionOf(html)).toBe(see);
	});

	it('keeps the description it states', () => {
		const html = drawn('<meta name="description" content="Own." />', 'Header.');
		expect(withPageHead(html, '/docs/stack/bun')).toBe(html);
	});
});
