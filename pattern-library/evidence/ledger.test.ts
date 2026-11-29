/**
 * Ledger validation (POE Slice 5): an observation that is malformed, about undeclared evidence,
 * self-contradictory or in conflict with another is never used, and says why.
 */
import { describe, expect, it } from 'vitest';
import { LEDGER_FORMAT, type LedgerObservation, type PatternEvidence, validateLedger } from './evidence-model.ts';

const declared: PatternEvidence = {
	id: 'both',
	ref: 'r/both',
	record: 'r',
	kind: 'unit-test',
	path: 'src/both.test.ts',
	covers: [{ invariant: 'a' }],
	environments: ['node'],
};
const declaredMap = new Map([[declared.ref, declared]]);

const good = (): LedgerObservation => ({
	evidence: 'r/both',
	record: 'r',
	kind: 'unit-test',
	lane: 'vitest',
	result: 'passed',
	counts: { passed: 2, failed: 0, expectedFailures: 0, unexpectedPasses: 0, skipped: 0, missing: 0 },
	missing: [],
	failures: [],
	covers: declared.covers,
	declaredEnvironments: ['node'],
	observed: { runner: 'vitest 4.1.12', runtime: 'node 24', platform: 'linux-x64', environments: ['node'] },
	executedAt: '2026-11-29T10:00:00.000Z',
	contentIdentity: '0123456789abcdef0123456789abcdef',
	packages: {},
	invariantDigests: { 'r#a': '0123456789abcdef' },
	provenance: { by: 'cloud', command: 'bun run test' },
	run: '0b8c4a6e-1f2d-4c3b-9a8e-7d6c5b4a3f21',
});
const ledger = (...observations: unknown[]) => ({ format: LEDGER_FORMAT, note: '', observations });
const problemsOf = (...observations: unknown[]) =>
	[...validateLedger(ledger(...observations), declaredMap).problems.values()].flat();

describe('validateLedger', () => {
	it('accepts a well-formed observation of declared evidence', () => {
		const { valid, problems } = validateLedger(ledger(good()), declaredMap);
		expect(valid).toHaveLength(1);
		expect(problems.size).toBe(0);
	});

	it('rejects a ledger of another format outright', () => {
		const { valid, problems } = validateLedger({ format: 1, observations: [good()] }, declaredMap);
		expect(valid).toEqual([]);
		expect([...problems.values()].flat()[0]).toContain('format 1');
	});

	it('rejects an observation of evidence the registry does not declare', () => {
		expect(problemsOf({ ...good(), evidence: 'r/ghost' })).toContain('no such evidence is declared in the registry');
	});

	it('rejects a machine observation that names no run', () => {
		const { run: _run, ...unbound } = good();
		expect(problemsOf(unbound).join()).toContain('no run identity');
	});

	it('rejects a wrong record, kind or lane', () => {
		const problems = problemsOf({ ...good(), record: 'q', kind: 'db-test', lane: 'live' });
		expect(problems.join(' | ')).toMatch(/owning record q.*kind db-test.*lane live/);
	});

	it('rejects a "passed" that its own counts contradict', () => {
		const mixed = { ...good(), counts: { ...good().counts, expectedFailures: 1 } };
		expect(problemsOf(mixed)).toContain(
			'result "passed" contradicts its counts: a pass needs passed tests and nothing else',
		);
		expect(problemsOf({ ...good(), counts: { ...good().counts, passed: 0 } })).toHaveLength(1);
	});

	it('rejects an unknown result, a missing digest, a malformed identity, no observed environment or provenance', () => {
		const broken = {
			...good(),
			result: 'green',
			invariantDigests: {},
			contentIdentity: 'abc',
			observed: undefined,
			provenance: { by: 'robot', command: 'x' },
			executedAt: 'yesterday',
		};
		expect(problemsOf(broken)).toHaveLength(6);
	});

	it('uses neither of two conflicting observations for the same evidence and lane', () => {
		const { valid, problems } = validateLedger(
			ledger(good(), { ...good(), result: 'failed', counts: { ...good().counts, passed: 0, failed: 1 } }),
			declaredMap,
		);
		expect(valid).toEqual([]);
		expect([...problems.values()].flat()[0]).toContain('conflicting results');
	});
});
