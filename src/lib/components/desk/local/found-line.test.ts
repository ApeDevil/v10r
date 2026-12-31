import { expect, it } from 'vitest';
import { foundLine } from './found-line.ts';

const shown = (...asked: Parameters<typeof foundLine>) => {
	const line = foundLine(...asked);
	return line && `${line.before}[${line.word}]${line.after}`;
};

it.each([
	['a.md', '# Trip\r\n\r\nWe need a tent and a map.', 'tent', 'We need a [tent] and a map.'],
	['a.md', 'a map\na tent\nthe tent and the map', 'map tent', 'the [tent] and the map'],
	['a.md', 'a map\nno more', 'map tent', 'a [map]'],
	['a.md', 'Cafe\u0301 Größe', 'café', '[Café] Größe'],
	['a.json', '{"kind":"desk-sheet","cells":{"A1":{"raw":"Rent \\"May\\""}}}', 'may', 'Rent "[May]"'],
	['a.md', 'nothing', 'tent', null],
])('shows the line of %s that was found', (path, text, asked, expected) => {
	expect(shown(path, text, asked)).toBe(expected);
});

it('cuts a long line around the word', () => {
	const line = foundLine('a.md', `${'left '.repeat(50)}needle ${'right '.repeat(50)}`, 'needle');
	expect([line?.before.length, line?.word, line?.after.length]).toEqual([31, 'needle', 71]);
});
