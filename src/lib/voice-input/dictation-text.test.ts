import { describe, expect, it } from 'vitest';
import { dictationSpot, insertDictation } from './dictation-text.ts';

describe('insertDictation', () => {
	it.each([
		['', 0, 'hello', 'hello', 5],
		['Tell me', 7, 'about caching', 'Tell me about caching', 21],
		['Tell me ', 8, 'about caching', 'Tell me about caching', 21],
		['Tell caching', 5, 'me about', 'Tell me about caching', 13],
		['Tell me.', 7, 'more', 'Tell me more.', 12],
		['kept', 2, '', 'kept', 2],
	])('puts words into %j at %i', (typed, at, transcript, text, caret) => {
		expect(insertDictation(dictationSpot(typed, at), transcript)).toEqual({ text, caret });
	});
});
