/**
 * Recording a runner report: a result is bound only to the snapshot its run started
 * with, and only a finished report of the requested run is ever recorded. Negative fixtures: each is
 * one way a ledger could come to claim more than a run showed.
 */
import { describe, expect, it } from 'vitest';
import type { ReportedModule } from './aggregate.ts';
import { LEDGER_FORMAT, type PatternEvidence, type VerificationLedger } from './evidence-model.ts';
import { invariantDigestOf } from './invariant-digest.ts';
import {
	bindingProblem,
	type EvidenceSnapshot,
	RUN_REPORT_FORMAT,
	type RunReport,
	recordRun,
	reportProblems,
	snapshotOf,
	unreportableBrowserRun,
	untracedBunFailure,
} from './run-report.ts';

const RUN = '0b8c4a6e-1f2d-4c3b-9a8e-7d6c5b4a3f21';
const OTHER_RUN = '11111111-2222-4333-8444-555555555555';
const TEXT = 'Requests are refused before any work.';

const entry: PatternEvidence = {
	id: 'refusal',
	ref: 'r/refusal',
	record: 'r',
	kind: 'unit-test',
	path: 'src/refusal.test.ts',
	tests: ['refusal'],
	covers: [{ invariant: 'a' }],
	environments: ['node'],
};
const identity = { identity: 'a'.repeat(32), missing: [], packages: {} };
const snapshot = (text = TEXT, over: Partial<PatternEvidence> = {}, id = identity): EvidenceSnapshot =>
	snapshotOf({ ...entry, ...over }, id, () => invariantDigestOf(text));
const module: ReportedModule = {
	file: entry.path,
	project: 'unit',
	environments: ['node'],
	state: 'passed',
	errors: [],
	tests: [{ path: ['refusal', 'answers 401'], state: 'passed', mode: 'run', fails: false, errors: [] }],
};
const report = (over: Partial<RunReport> = {}): RunReport => ({
	format: RUN_REPORT_FORMAT,
	lane: 'vitest',
	run: RUN,
	status: 'finished',
	startedAt: '2026-11-29T10:00:00.000Z',
	finishedAt: '2026-11-29T10:01:00.000Z',
	reason: 'passed',
	runner: 'vitest 4',
	runtime: 'node 24',
	platform: 'linux-x64',
	filtered: false,
	unhandledErrors: [],
	snapshot: { [entry.ref]: snapshot() },
	modules: [module],
	...over,
});
const empty: VerificationLedger = { format: LEDGER_FORMAT, note: 'test', observations: [] };
const provenance = { by: 'cloud' as const, command: 'test' };
const record = (r: RunReport, now: EvidenceSnapshot = snapshot(), ledger = empty) =>
	recordRun({ ledger, report: r, evidence: [entry], now: { [entry.ref]: now }, provenance, note: 'test' });

describe('binding a result to the run snapshot', () => {
	it('records a result whose snapshot equals today, with the run identity and the snapshot digests', () => {
		const { ledger, unbound } = record(report());
		expect(unbound).toEqual([]);
		expect(ledger.observations[0]).toMatchObject({
			result: 'passed',
			run: RUN,
			contentIdentity: identity.identity,
			invariantDigests: { 'r#a': invariantDigestOf(TEXT) },
		});
	});

	it('an invariant whose text changed after the run started does not inherit the result', () => {
		const { ledger, unbound } = record(report(), snapshot('Requests are refused, and logged, before any work.'));
		expect(ledger.observations).toEqual([]);
		expect(unbound[0]).toContain('the meaning of r#a changed after the run started');
	});

	it('an invariant that changed keeps the earlier observation untouched (it goes stale on its own)', () => {
		const earlier = record(report()).ledger;
		const { ledger } = record(
			report({
				run: OTHER_RUN,
				modules: [{ ...module, state: 'failed', tests: [{ ...module.tests[0], state: 'failed', errors: ['boom'] }] }],
			}),
			snapshot('A different meaning entirely, written after the run.'),
			earlier,
		);
		expect(ledger.observations).toEqual(earlier.observations);
	});

	it('a scope that changed after the run started (covers, tests, environments) is not bound', () => {
		const changed = snapshot(TEXT, { tests: ['refusal > answers 401', 'refusal > answers 403'] });
		expect(record(report(), changed).unbound[0]).toContain('declaration or verification scope changed');
	});

	it('files that changed after the run started are not bound', () => {
		const changed = snapshot(TEXT, {}, { ...identity, identity: 'b'.repeat(32) });
		expect(record(report(), changed).unbound[0]).toContain('files or packages changed');
	});

	it('evidence declared after the run started is not bound', () => {
		expect(record(report({ snapshot: {} })).unbound[0]).toContain('declared after the run started');
	});

	it('the digests recorded are the snapshot ones, never re-read at recording time', () => {
		const before = snapshot();
		const r = report({ snapshot: { [entry.ref]: before } });
		expect(record(r).ledger.observations[0].invariantDigests).toBe(before.invariants);
	});

	it('bindingProblem is null only when everything matches', () => {
		expect(bindingProblem(snapshot(), snapshot())).toBeNull();
		expect(bindingProblem(undefined, snapshot())).not.toBeNull();
	});
});

describe('a browser run that may have left tests out', () => {
	const spec = 'tests/browser/webmcp.spec.ts';
	const reasonFor = (change: Partial<Parameters<typeof unreportableBrowserRun>[0]> = {}) =>
		unreportableBrowserRun({
			commandLine: ['test', spec],
			greps: [/.*/, null],
			baseURLs: ['http://localhost:5173'],
			sources: ["test('a', () => {})"],
			sharded: false,
			interactive: false,
			...change,
		});

	it.each([
		['-g', 'one test'],
		['-gone'],
		['-xg', 'one test'],
		['-xgone'],
		['--grep=one test'],
		['--grep-invert', 'one test'],
		['--shard=1/2'],
		['--last-failed'],
		['--test-list', 'one.txt'],
		['--list'],
		['--ui'],
		['--a-flag-of-a-later-version'],
		[`${spec}:64`],
		['webmcp:64'],
		['webmcp.spec:64:3'],
	])('is refused by its command line: %s', (...selection) => {
		expect(reasonFor({ commandLine: ['test', spec, ...selection] })).toContain('may leave out tests');
	});

	it.each([
		"test.only('a', () => {})",
		"test.describe.serial.only('a', () => {})",
		"test.describe.parallel.only('a', () => {})",
		"test\n\t.only('a', () => {})",
		"it.only.call(null, 'a', () => {})",
	])('is refused for a focused test: %s', (source) => {
		expect(reasonFor({ sources: ["test('b', () => {})", source] })).toContain('.only');
	});

	it('is refused for a configured name filter and for a run without a command line', () => {
		expect(reasonFor({ greps: [/.*/, /alpha/] })).toContain('by name');
		expect(reasonFor({ greps: [[/alpha/, /beta/]] })).toContain('by name');
		expect(reasonFor({ commandLine: ['test-server'] })).toContain('not started');
		expect(reasonFor({ commandLine: [] })).toContain('not started');
		expect(reasonFor({ sharded: true })).toContain('shard');
		expect(reasonFor({ interactive: true })).toContain('interactively');
	});

	it('is refused for an app on another machine', () => {
		for (const address of ['https://www.v10r.dev', 'http://localhost.example', 'nowhere', undefined])
			expect(reasonFor({ baseURLs: [address] })).toContain('outside this machine');
	});

	it('is reported when whole files ran against a local app', () => {
		expect(reasonFor()).toBeNull();
		expect(reasonFor({ commandLine: ['test'], baseURLs: ['http://127.0.0.1:4180'] })).toBeNull();
		expect(
			reasonFor({
				commandLine: ['test', '--trace', 'off', '--output=out/pw-g', '-x', '--workers', '1', spec, 'produce'],
			}),
		).toBeNull();
	});
});

describe('a bun run that failed outside its tests', () => {
	const module = (state: 'passed' | 'failed'): ReportedModule => ({
		file: 'mcp/server.test.ts',
		project: 'bun',
		environments: ['bun'],
		state,
		errors: [],
		tests: [{ path: ['a'], state, mode: 'run', fails: false, errors: [] }],
	});

	it('is a problem when no reported test explains the exit status', () => {
		expect(untracedBunFailure(1, [module('passed')])).toContain('exited 1');
		expect(untracedBunFailure(1, [module('failed')])).toBeUndefined();
		expect(untracedBunFailure(0, [module('passed')])).toBeUndefined();
	});
});

describe('report integrity', () => {
	it('a running report (crashed or killed run) is refused', () => {
		expect(reportProblems(report({ status: 'running' }), 'vitest').join()).toContain('did not finish');
		expect(() => record(report({ status: 'running' }))).toThrow(/report refused/);
	});

	it('an interrupted run records nothing', () => {
		expect(() => record(report({ reason: 'interrupted' }))).toThrow(/interrupted/);
	});

	it('a report from another run than the requested one is refused', () => {
		expect(reportProblems(report({ run: OTHER_RUN }), 'vitest', RUN).join()).toContain('never reused');
		expect(reportProblems(report(), 'vitest', RUN)).toEqual([]);
	});

	it('a missing report is a problem, never an empty success', () => {
		expect(reportProblems(null, 'vitest')).toEqual(['no report']);
	});

	it('a report of another lane, an old format or no run identity is refused', () => {
		expect(reportProblems(report({ lane: 'bun' }), 'vitest').join()).toContain('lane bun');
		expect(reportProblems({ ...report(), format: 1 }, 'vitest').join()).toContain('format 1');
		expect(reportProblems(report({ run: 'yesterday' }), 'vitest').join()).toContain('no run identity');
	});

	it('a reporter that could not capture the snapshot makes its report unrecordable', () => {
		expect(reportProblems(report({ problem: 'no snapshot' }), 'vitest').join()).toContain('no snapshot');
	});

	it('recording the same outcome again changes nothing', () => {
		const first = record(report()).ledger;
		const again = record(report({ run: OTHER_RUN, finishedAt: '2026-11-30T00:00:00.000Z' }), snapshot(), first);
		expect(again.recorded).toBe(0);
		expect(again.ledger.observations[0].run).toBe(RUN);
	});

	it('only the report lane is recorded: a bun-lane entry is untouched by a Vitest report', () => {
		const bunEntry = { ...entry, runner: 'bun' as const };
		const outcome = recordRun({
			ledger: empty,
			report: report(),
			evidence: [bunEntry],
			now: { [entry.ref]: snapshotOf(bunEntry, identity, () => invariantDigestOf(TEXT)) },
			provenance,
			note: 'test',
		});
		expect(outcome.ledger.observations).toEqual([]);
	});
});
