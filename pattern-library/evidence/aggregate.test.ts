/**
 * Aggregation regression fixtures (POE Slice 5): a mixed selection must never come out `passed` when
 * any part of it is an expected failure, an unexpected pass, a skip, a missing test or a broken run.
 */
import { describe, expect, it } from 'vitest';
import { aggregate, type ReportedModule, type ReportedTest, selectTests } from './aggregate.ts';

const test = (title: string, extra: Partial<ReportedTest> = {}): ReportedTest => ({
	path: ['suite', title],
	state: 'passed',
	mode: 'run',
	fails: false,
	errors: [],
	...extra,
});
const module = (tests: ReportedTest[], errors: string[] = []): ReportedModule => ({
	file: 'src/x.test.ts',
	project: 'unit',
	environments: ['node'],
	state: errors.length > 0 ? 'failed' : 'passed',
	errors,
	tests,
});
const clean = { interrupted: false, unhandledErrors: [] };

describe('aggregate', () => {
	it('ordinary passes are passed', () => {
		expect(aggregate(module([test('a'), test('b')]), undefined, clean)).toMatchObject({
			result: 'passed',
			counts: { passed: 2 },
		});
	});

	it('passes mixed with an expected failure are expected-failure, never passed', () => {
		// Vitest reports a `.fails` test that failed as expected with state "passed".
		const result = aggregate(module([test('a'), test('known defect', { fails: true })]), undefined, clean);
		expect(result.result).toBe('expected-failure');
		expect(result.counts).toMatchObject({ passed: 1, expectedFailures: 1, unexpectedPasses: 0 });
	});

	it('an expected-failure test that passed is a failure, not concealed', () => {
		// …and one that unexpectedly passed with state "failed" ("Expect test to fail").
		const result = aggregate(
			module([test('a'), test('known defect', { fails: true, state: 'failed', errors: ['Expect test to fail'] })]),
			undefined,
			clean,
		);
		expect(result.result).toBe('failed');
		expect(result.counts.unexpectedPasses).toBe(1);
		expect(result.failures).toContain('suite > known defect: expected to fail, but passed');
	});

	it('an ordinary failure outranks everything and keeps its message', () => {
		const result = aggregate(
			module([test('a'), test('b', { state: 'failed', errors: ['expected 1 to be 2'] }), test('c', { fails: true })]),
			undefined,
			clean,
		);
		expect(result.result).toBe('failed');
		expect(result.failures).toEqual(['suite > b: expected 1 to be 2']);
	});

	it('a skipped test among passes is skipped, not passed', () => {
		const result = aggregate(module([test('a'), test('b', { mode: 'skip', state: 'skipped' })]), undefined, clean);
		expect(result.result).toBe('skipped');
		expect(result.counts).toMatchObject({ passed: 1, skipped: 1 });
	});

	it('a declared test that did not run makes the result incomplete', () => {
		const result = aggregate(module([test('a')]), ['suite > a', 'suite > renamed'], clean);
		expect(result.result).toBe('incomplete');
		expect(result.missing).toEqual(['suite > renamed']);
	});

	it('a module or hook error makes the result incomplete even when every test passed', () => {
		const result = aggregate(module([test('a')], ['afterAll: connection reset']), undefined, clean);
		expect(result.result).toBe('incomplete');
		expect(result.failures).toEqual(['afterAll: connection reset']);
	});

	it('an interrupted run or an unhandled error is incomplete', () => {
		expect(aggregate(module([test('a')]), undefined, { interrupted: true, unhandledErrors: [] }).result).toBe(
			'incomplete',
		);
		expect(aggregate(module([test('a')]), undefined, { interrupted: false, unhandledErrors: ['EPIPE'] }).result).toBe(
			'incomplete',
		);
	});

	it('a selection that matches nothing in a clean module is not-run', () => {
		expect(aggregate(module([]), undefined, clean).result).toBe('not-run');
	});
});

describe('selectTests: unambiguous identities', () => {
	const tests = [test('refuses'), test('refuses twice'), { ...test('x'), path: ['suite', 'nested', 'x'] }];

	it('selects an exact full name, not every title that starts with it', () => {
		expect(selectTests(module(tests), ['suite > refuses']).selected.map((t) => t.path.at(-1))).toEqual(['refuses']);
	});

	it('selects a whole suite by its prefix', () => {
		expect(selectTests(module(tests), ['suite > nested']).selected.map((t) => t.path.at(-1))).toEqual(['x']);
	});

	it('reports a declared identity that matches nothing', () => {
		expect(selectTests(module(tests), ['suite > gone']).missing).toEqual(['suite > gone']);
	});
});
