import { describe, expect, it } from 'vitest';
import { comparePerApp } from '../application-delivery/statistics.mjs';
import applications from './applications.json';
import {
	describeWay,
	exactProbability,
	handedRuns,
	newcombeInterval,
	offeredRuns,
	primaryTests,
	ratioInterval,
} from './outcomes.mjs';
import plan from './plan.json';

describe('outcome of the application trials', () => {
	it.each([{ corrected: true }, { corrected: false }])('shows nothing for an offered library (%o)', (checks) => {
		const tests = primaryTests(offeredRuns(checks), ['cards', 'mcp']);
		expect(tests).toHaveLength(4);
		for (const { adjusted } of tests) expect(adjusted).toBeGreaterThan(0.05);
	});

	it.each([{ corrected: true }, { corrected: false }])('shows nothing for cards in the brief (%o)', (checks) => {
		for (const { adjusted } of primaryTests(handedRuns(checks), ['handed'])) expect(adjusted).toBeGreaterThan(0.05);
	});

	it('holds eight whole pairs, each run with its first attempt', () => {
		const runs = handedRuns({ corrected: true });
		const pairs = Object.values(Object.groupBy(runs, ({ block }: { block: number }) => String(block)));
		expect(pairs).toHaveLength(plan.pairs);
		for (const pair of pairs) expect(pair?.map(({ arm }) => arm).sort()).toEqual(plan.ways);
		expect(runs.some((run: { void: boolean; late: boolean }) => run.void || run.late)).toBe(false);
		expect(Object.keys(applications)).toEqual(runs.map(({ run }: { run: string }) => run));
	});

	it('counts the faultless applications that the report states', () => {
		const faultless = (way: string) =>
			describeWay(handedRuns({ corrected: true }).filter(({ arm }: { arm: string }) => arm === way)).faultless;
		expect([faultless('docs'), faultless('handed')]).toEqual([5, 3]);
	});
});

describe('intervals', () => {
	const strata = [
		{ one: [1, 2, 4], other: [3, 5, 6] },
		{ one: [2, 9, 4], other: [8, 7, 5] },
	];

	it('gives the same exact probability as the frozen statistics', () => {
		expect(exactProbability(strata)).toBeCloseTo(comparePerApp(strata).p, 12);
		expect(exactProbability(strata.slice(0, 1))).toBeCloseTo(comparePerApp(strata.slice(0, 1)).p, 12);
	});

	it('finds a doubled value and leaves out an unchanged one', () => {
		const other = [10, 11, 12, 13, 14, 15];
		const { ratio, from, to } = ratioInterval([{ one: other.map((value) => value * 2), other }]);
		expect(ratio).toBeCloseTo(2, 10);
		expect(from).toBeGreaterThan(1.5);
		expect(to).toBeLessThan(2.7);
	});

	it('agrees with the published example of a difference between shares', () => {
		const { from, to } = newcombeInterval({ successes: 56, runs: 70 }, { successes: 48, runs: 80 });
		expect(from).toBeCloseTo(0.0524, 4);
		expect(to).toBeCloseTo(0.3339, 4);
	});
});
