import { describe, expect, it } from 'vitest';
import { isWellFormedText, truncateText } from './well-formed-text.ts';

describe('well-formed text', () => {
	it('tells a whole character from half of one', () => {
		for (const text of ['', 'Ada', 'Ada 🧬', '👩‍🔬']) expect(isWellFormedText(text)).toBe(true);
		for (const text of ['\ud83e', '\udde6x', '🧬\ud83e', '\udde6\ud83e']) expect(isWellFormedText(text)).toBe(false);
	});

	it('truncates to the limit, one unit shorter when the limit falls inside a character', () => {
		expect(truncateText('abcdef', 3)).toBe('abc');
		expect(truncateText('ab', 3)).toBe('ab');
		expect(truncateText('ab🧬', 4)).toBe('ab🧬');
		expect(truncateText('ab🧬c', 3)).toBe('ab');
	});
});
