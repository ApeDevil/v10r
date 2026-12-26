import { describe, expect, it } from 'vitest';
import { showcases } from '#lib/showcases/catalog/registry.ts';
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
		expect(html).toContain('<title>Tokens - UI Components - v10r</title>');
		expect(descriptionOf(html)).toMatch(/^Every design token with its value/);
		expect(html).toMatch(/<body data-x="1">\s*<noscript><h1>Tokens - UI Components<\/h1><p>Every design token/);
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

	it('names the page first where its header repeats the sentence of the showcase', () => {
		const card = showcases.find(({ href }) => href === '/showcases/shell');
		const html = withPageHead(drawn('', card?.description() ?? ''), '/showcases/shell/toasts');
		expect(descriptionOf(html)).toBe(`Toasts. ${card?.description()}`);
	});

	it('keeps the description it states', () => {
		const html = drawn('<meta name="description" content="Own." />', 'Header.');
		expect(withPageHead(html, '/docs/stack/bun')).toBe(html);
	});
});
