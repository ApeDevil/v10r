import { describe, expect, it } from 'vitest';
import {
	clipLines,
	correctWithoutOpenChecks,
	smallestLevelNeverWrongAbove,
} from '../../../scripts/patterns/smallest-context.ts';

const run = (level: 'none' | 'card' | 'excerpt' | 'full', correct: boolean) => ({ level, correct });

describe('smallest reliable context', () => {
	it('is the smallest level with no wrong run there or above', () => {
		expect(
			smallestLevelNeverWrongAbove([run('none', false), run('card', true), run('excerpt', true), run('full', true)]),
		).toBe('card');
	});

	it('does not count a level below one that failed', () => {
		expect(
			smallestLevelNeverWrongAbove([run('none', true), run('card', true), run('excerpt', false), run('full', true)]),
		).toBe('full');
	});

	it('is not found when the largest level fails or was never run', () => {
		expect(smallestLevelNeverWrongAbove([run('card', true), run('full', true), run('full', false)])).toBeNull();
		expect(smallestLevelNeverWrongAbove([run('none', true), run('card', true)])).toBeNull();
	});

	it('forgives only checks that both reviewers called open', () => {
		const open = 'implied: a turn that ended without an answer does not pass: expected true';
		expect(correctWithoutOpenChecks({ correct: false, failures: [open] })).toBe(true);
		expect(correctWithoutOpenChecks({ correct: false, failures: [open, 'implied: another check: x'] })).toBe(false);
		expect(correctWithoutOpenChecks({ correct: false, failures: [] })).toBe(false);
	});

	it('cuts context at a whole line within the byte limit', () => {
		expect(clipLines('äöü\nabc\ndef', 11)).toBe('äöü\nabc');
		expect(clipLines('abc', 3)).toBe('abc');
	});
});
