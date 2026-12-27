import { expect, it } from 'vitest';
import { linksWithoutTarget } from './document-links.ts';
import { pathCollisionKey } from './portable-path.ts';

const absent = new Set(['images/chart (1).png', 'notes/Übersicht.md', 'raw data.csv'].map(pathCollisionKey));
const found = (text: string, path = 'notes/plan.md') => linksWithoutTarget(path, text, absent);

it('finds links to files that are absent, however they are written', () => {
	expect(found('![a](../images/chart%20(1).png "title") and [b](./%C3%BCbersicht.md#part)')).toEqual([
		'../images/chart%20(1).png',
		'./%C3%BCbersicht.md#part',
	]);
	expect(found('see [data][d]\n\n[d]: <../raw data.csv>\n')).toEqual(['../raw data.csv']);
});

it('finds links that leave the project', () => {
	expect(found('[other](../../Other/plan.md) [again](../../Other/plan.md)')).toEqual(['../../Other/plan.md']);
});

it('leaves alone what works in the copy or was never a file', () => {
	const text =
		'[a](other.md) [b](https://example.org/x.md) [c](#part) [d](/images/x.png) [e](mailto:a@b.c) [f](C:\\x.md) [g](%zz) [h]()';
	expect(found(text)).toEqual([]);
	expect(found('[a](../raw%20data.csv)', 'notes/table.csv')).toEqual([]);
});

it('stays quick on text made to slow it down', () => {
	const started = performance.now();
	for (const text of [
		']('.repeat(100_000),
		`](${'('.repeat(100_000)}`,
		`](${'(a'.repeat(50_000)}`,
		`[${'['.repeat(100_000)}`,
	])
		found(text);
	expect(performance.now() - started).toBeLessThan(2000);
});
