import { describe, expect, it } from 'vitest';
import { losesMuch } from './replaced-text.ts';

const words = (count: number, from = 0) => Array.from({ length: count }, (_, at) => `word${at + from}`).join(' ');

describe('whether a replaced text would be missed', () => {
	it.each([
		['everything deleted', words(50), '', true],
		['a short text deleted', 'hello', '', true],
		['everything replaced by a text of the same length', words(50), words(50, 100), true],
		['a third of a short text deleted', words(9), words(5), true],
		['a page deleted from a long text', words(2000), words(1900), true],
		['a word deleted', words(50), words(49), false],
		['a text that went on', words(50), words(60), false],
		['a word that was finished', 'some wor', 'some words', false],
		[
			'two paragraphs that changed places',
			`${words(50)}\n\n${words(50, 50)}`,
			`${words(50, 50)}\n\n${words(50)}`,
			false,
		],
		['corrections far apart in a long text', `teh ${words(500)} teh`, `the ${words(500)} the`, false],
		['nothing was there', '', 'text', false],
	])('%s', (_, before, after, expected) => expect(losesMuch(before, after)).toBe(expected));
});
