import { execFile } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const CACHE = join(process.cwd(), 'node_modules/.cache/v10r');
const PLANTED = {
	'executed.proof.test.ts': `it('holds', () => {});`,
	'skipped.proof.test.ts': `it.skip('is left out', () => {});`,
	'partial.proof.test.ts': `it('holds', () => {}); it.skipIf(true)('needs a server', () => {});`,
	'failing.proof.test.ts': `it('breaks', () => { throw new Error('broken'); });`,
};

let folder: string;

beforeAll(() => {
	mkdirSync(CACHE, { recursive: true });
	folder = mkdtempSync(join(CACHE, 'lane-'));
	for (const [file, source] of Object.entries(PLANTED)) writeFileSync(join(folder, file), source);
	writeFileSync(
		join(folder, 'vitest.config.ts'),
		`import { LaneReporter } from '${join(import.meta.dirname, 'lane-reporter.ts')}';
		const isRequested = Boolean(process.env.PROOF_LANE);
		const lane = { name: 'proof', files: '*.proof.test.ts', command: 'run the proof lane' };
		const project = (name, include) => ({ test: { name, include, globals: true, passWithNoTests: true } });
		export default { test: {
			passWithNoTests: true,
			reporters: ['default', new LaneReporter([lane], isRequested ? ['proof'] : [])],
			projects: [project('unit', ['*.unit.test.ts']), ...(isRequested ? [project('proof', ['*.proof.test.ts'])] : [])],
		} };`,
	);
});

afterAll(() => rmSync(folder, { recursive: true, force: true }));

function run(args: string[], { isRequested = true } = {}) {
	const { VITEST: _, ...inherited } = process.env;
	const vitest = join(process.cwd(), 'node_modules/vitest/vitest.mjs');
	return new Promise<{ code: number; output: string }>((resolve) => {
		execFile(
			process.execPath,
			[vitest, 'run', '--root', folder, ...args],
			{ env: { ...inherited, NO_COLOR: '1', PROOF_LANE: isRequested ? '1' : '' } },
			(error, stdout, stderr) => resolve({ code: error ? Number(error.code) : 0, output: stdout + stderr }),
		);
	});
}

describe('a run asked for an optional lane', () => {
	it.concurrent.each([
		['executed', ['executed.proof'], 0, 'EXECUTED, 1 test ran in 1 file'],
		['a failing test', ['failing.proof'], 1, 'EXECUTED, 1 test ran in 1 file'],
		['every test skipped', ['skipped.proof'], 1, 'SKIPPED, none of 1 test ran'],
		['one test skipped', ['partial.proof'], 1, 'but 1 SKIPPED:\n    partial.proof.test.ts > needs a server'],
		['one test chosen by name', ['partial.proof', '-t', 'holds'], 0, '1 left out by name'],
		['a name no test has', ['executed.proof', '-t', 'renamed'], 1, 'SKIPPED, none of 1 test ran'],
		['no such file', ['renamed.proof'], 1, 'ABSENT, no test ran; no test file matches renamed.proof'],
		['one of two files gone', ['executed.proof', 'renamed.proof'], 1, 'no test file matches renamed.proof'],
	])('%s', { timeout: 60_000 }, async (_case, args, code, summary) => {
		const result = await run(args);
		expect(result.output).toContain(summary);
		expect(result.code).toBe(code);
	});
});

describe('a run that did not ask for the lane', () => {
	it.concurrent('names it as not run and passes', { timeout: 60_000 }, async () => {
		const result = await run([], { isRequested: false });
		expect(result.output).toContain('proof lane: NOT REQUESTED, 4 test files not run (run the proof lane)');
		expect(result.code).toBe(0);
	});

	it.concurrent('fails when one of its files was named', { timeout: 60_000 }, async () => {
		const result = await run(['./executed.proof.test.ts'], { isRequested: false });
		expect(result.output).toContain('NOT REQUESTED');
		expect(result.code).toBe(1);
	});
});
