import { describe, expect, it } from 'vitest';
import { decisionsFor } from './review-labels.ts';

describe('decisionsFor', () => {
	it.each([
		['visible', ['dismiss', 'hide', 'remove']],
		['hidden', ['restore', 'uphold', 'remove']],
		['removed', ['restore', 'uphold']],
	] as const)('offers what fits %s content', (status, choices) => {
		expect(decisionsFor({ status, isDeleted: false })).toEqual(choices);
	});

	it('offers only a ruling on the reports when there is nothing left to hide', () => {
		expect(decisionsFor(null)).toEqual(['uphold', 'dismiss']);
		expect(decisionsFor({ status: 'visible', isDeleted: true })).toEqual(['uphold', 'dismiss']);
	});
});
