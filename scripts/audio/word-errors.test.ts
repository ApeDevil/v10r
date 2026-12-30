import { describe, expect, test } from 'bun:test';
import { missingSentences, scoreWords, wordsOf } from './word-errors.ts';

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

describe('missingSentences', () => {
	const sentences = ['The green door opens slowly.', 'A small boat crossed the lake.'];
	test('finds every sentence although one was started twice', () => {
		expect(
			missingSentences(sentences, 'the green door the green door opens slowly a small boat crossed the lake', 0.2),
		).toEqual([]);
	});
	test('accepts words that were joined', () => {
		expect(
			missingSentences(['Der Abschnitt Entscheidungen wächst.'], 'der abschnittentscheidungen wächst', 0.1),
		).toEqual([]);
	});
	test('names the sentence that was not heard', () => {
		expect(missingSentences(sentences, 'the green door opens slowly', 0.4)).toEqual(['A small boat crossed the lake.']);
		expect(missingSentences(sentences, '', 0.2)).toEqual(sentences);
	});
});
