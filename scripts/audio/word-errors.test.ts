import { describe, expect, test } from 'bun:test';
import { scoreWords, wordsOf } from './word-errors.ts';

describe('scoreWords', () => {
	test('ignores case, punctuation and spelling variants of the same letter', () => {
		expect(scoreWords('Ещё раз, bitte: die Straße!', 'еще раз bitte die strasse').errors).toBe(0);
	});
	test('counts a replaced, a missing and an added word once each', () => {
		expect(scoreWords('the green door opens', 'the red door opens').errors).toBe(1);
		expect(scoreWords('the green door opens', 'the door opens').errors).toBe(1);
		expect(scoreWords('the green door opens', 'the green door opens now').errors).toBe(1);
	});
	test('rates silence as every word lost', () => {
		expect(scoreWords('the green door opens', '').rate).toBe(1);
	});
	test('refuses an expected text without words', () => {
		expect(() => scoreWords('...', 'anything')).toThrow();
		expect(wordsOf('...')).toEqual([]);
	});
});
