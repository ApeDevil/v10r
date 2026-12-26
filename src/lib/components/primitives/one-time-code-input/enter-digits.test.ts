import { describe, expect, it } from 'vitest';
import { enterDigits, wholeCodeIn } from './enter-digits.ts';

describe('enterDigits', () => {
	it('keeps digits only and moves the caret with them', () => {
		expect(enterDigits('12 a3', 5, 6)).toEqual({ code: '123', caret: 3 });
	});

	it('ignores a digit typed after the last box', () => {
		expect(enterDigits('1234567', 7, 6)).toEqual({ code: '123456', caret: 6 });
	});

	it('replaces the next digit when typing inside a full code', () => {
		expect(enterDigits('1293456', 3, 6)).toEqual({ code: '129456', caret: 3 });
	});

	it('inserts while boxes are still free', () => {
		expect(enterDigits('1923', 2, 6)).toEqual({ code: '1923', caret: 2 });
	});
});

describe('wholeCodeIn', () => {
	it('reads a complete code out of spaced text', () => {
		expect(wholeCodeIn(' 123 456\n', 6)).toBe('123456');
	});

	it('refuses a part of a code and a longer number', () => {
		expect(wholeCodeIn('12345', 6)).toBeNull();
		expect(wholeCodeIn('1234567', 6)).toBeNull();
	});
});
