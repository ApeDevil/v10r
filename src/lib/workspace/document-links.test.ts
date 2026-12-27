import { expect, it } from 'vitest';
import { relativeLinks } from './document-links.ts';

const paths = (text: string, document = 'notes/plan.md') => relativeLinks(document, text).map(({ path }) => path);

it('finds where links lead, however they are written', () => {
	const text =
		'![a](../images/chart%20(1).png "title") and [b](./%C3%BCbersicht.md#part) [again](./%C3%BCbersicht.md#part)';
	expect(relativeLinks('notes/plan.md', text)).toEqual([
		{ target: '../images/chart%20(1).png', path: 'images/chart (1).png' },
		{ target: './%C3%BCbersicht.md#part', path: 'notes/übersicht.md' },
	]);
	expect(paths('see [data][d]\n\n[d]: <../raw data.csv>\n')).toEqual(['raw data.csv']);
});

it('tells links apart that leave the project', () => {
	expect(relativeLinks('notes/plan.md', '[other](../../Other/plan.md)')).toEqual([
		{ target: '../../Other/plan.md', path: null },
	]);
});

it('passes over what is no relative link', () => {
	const text =
		'[b](https://example.org/x.md) [c](#part) [d](/images/x.png) [e](mailto:a@b.c) [f](C:\\x.md) [g](%zz) [h]()';
	expect(paths(text)).toEqual([]);
	expect(paths('[a](other.csv)', 'notes/table.csv')).toEqual([]);
});

it('stays quick on text made to slow it down', () => {
	const started = performance.now();
	for (const text of [
		']('.repeat(100_000),
		`](${'('.repeat(100_000)}`,
		`](${'(a'.repeat(50_000)}`,
		'['.repeat(100_000),
	])
		paths(text);
	expect(performance.now() - started).toBeLessThan(2000);
});
