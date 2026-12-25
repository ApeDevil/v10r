import { describe, expect, it } from 'vitest';
import stored from './figures.json';
import { conditions, fixedTests, smallTasks } from './figures.mjs';

describe('published application comparisons', () => {
	it('follow from the stored runs', () => {
		expect(conditions()).toEqual(stored.conditions);
		expect(smallTasks()).toEqual(stored.smallTasks);
	});

	it('count all 88 runs, none late or void', () => {
		expect(stored.conditions.reduce((sum, { runs }) => sum + runs, 0)).toBe(88);
		expect(stored.conditions.every(({ lateOrVoid }) => lateOrVoid === 0)).toBe(true);
	});

	it('show no effect in any test fixed before the runs', () => {
		const tests = fixedTests();
		expect(tests).toEqual(stored.fixedTests);
		expect(tests).toHaveLength(12);
		expect(tests.every(({ adjusted }) => adjusted > 0.05)).toBe(true);
	});
});
