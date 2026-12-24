import { describe, expect, it } from 'vitest';
import { nextToSend, urgencyOf } from './slow-link.ts';

describe('the slow link', () => {
	it('reads the urgency a browser states and assumes the default of 3', () => {
		expect(urgencyOf('u=0, i')).toBe(0);
		expect(urgencyOf('i, u=5')).toBe(5);
		expect(urgencyOf('i')).toBe(3);
		expect(urgencyOf(undefined)).toBe(3);
	});

	it('sends the most urgent first where the edge honours priorities, and takes turns among equals', () => {
		const urgencies = [1, 0, 1, 0];
		expect([0, 1, 2].map((turn) => nextToSend(urgencies, turn, 'honours'))).toEqual([1, 3, 1]);
	});

	it('gives every response a turn where the edge ignores them', () => {
		expect([0, 1, 2, 3].map((turn) => nextToSend([1, 0, 1], turn, 'ignores'))).toEqual([0, 1, 2, 0]);
	});
});
