import { describe, expect, it } from 'vitest';
import { placeAfterChange, shownText, typedInto } from './typed-text.ts';

const type = (stored: string, change: (shown: string) => string) => typedInto(stored, change(shownText(stored)));

it('shows what a text field holds', () => {
	expect(shownText('\uFEFFa\r\nb\rc\n')).toBe('a\nb\nc\n');
});

it('leaves the file as it is when nothing was typed', () => {
	const stored = '\uFEFFa\r\nb\nc\r';
	expect(type(stored, (shown) => shown)).toBe(stored);
});

it.each([
	['a word', 'one\r\ntwo\r\n', (shown: string) => shown.replace('two', 'zwei 🦖'), 'one\r\nzwei 🦖\r\n'],
	['a new line', 'one\r\ntwo', (shown: string) => shown.replace('two', '2\n3'), 'one\r\n2\r\n3'],
	['a line taken away', 'a\r\nb\r\nc', (shown: string) => shown.replace('b\n', ''), 'a\r\nc'],
	['everything replaced', 'a\r\nb', () => 'x\ny\nz', 'x\r\ny\r\nz'],
	['everything deleted', '\uFEFFa\r\nb', () => '', '\uFEFF'],
	['the first text of an empty file', '', () => 'a\nb', 'a\nb'],
	['the first line of a file with only a byte order mark', '\uFEFF', () => 'a\nb', '\uFEFFa\nb'],
])('keeps line ends and byte order mark: %s', (_what, stored, change, expected) => {
	expect(type(stored, change)).toBe(expected);
});

it('touches no line end outside the change in a file that mixes them', () => {
	expect(type('a\nb\r\nc\rd\r\ne', (shown) => shown.replace('c', 'C1\nC2'))).toBe('a\nb\r\nC1\r\nC2\rd\r\ne');
});

it('shows again exactly what was typed, wherever one character goes in or out', () => {
	const stored = '\uFEFF\r\n\n\r\rä\r\n\r\n🦖\n';
	const shown = shownText(stored);
	for (let at = 0; at <= shown.length; at++)
		for (const typed of [
			`${shown.slice(0, at)}\n${shown.slice(at)}`,
			`${shown.slice(0, at)}x${shown.slice(at)}`,
			shown.slice(0, at) + shown.slice(at + 1),
		])
			expect(shownText(typedInto(stored, typed))).toBe(typed);
});

describe('the cursor after another program changed the text', () => {
	it.each([
		['one two', 'one two three', 7, 7],
		['one two', 'zero one two', 4, 9],
		['one two three', 'one three', 13, 9],
		['one two three', 'one 2 three', 5, 4],
		['aaa', 'aa', 3, 2],
	])('from %j to %j goes from %i to %i', (before, after, place, then) => {
		expect(placeAfterChange(before, after, place)).toBe(then);
	});
});
