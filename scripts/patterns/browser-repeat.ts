/**
 * Runs one browser spec several times under the same conditions and compares every test's outcome;
 * `--incomplete` plants runs that end early or leave tests out and checks that none reads as a pass.
 *
 *   PLAYWRIGHT_BASE_URL=http://localhost:4180 bun scripts/patterns/browser-repeat.ts tests/browser/ui-showcases.spec.ts [--runs 5] [--incomplete]
 *
 * Every run gets its own report directory and run identity, so the report `patterns:evidence`
 * would record is never touched. Needs an app that is already running.
 */
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { aggregate } from '../../pattern-library/evidence/aggregate.ts';
import { type RunReport, reportProblems } from '../../pattern-library/evidence/run-report.ts';

const ROOT = join(import.meta.dirname, '..', '..');
const FIRST_TEST_DONE = /^\s*(✓|✘|ok|x)\s+1\b/m;
const UNUSED_ADDRESS = 'http://localhost:9';

interface Attempt {
	/** Why the report cannot be recorded; empty when it can. */
	refused: string[];
	/** `<title>: <state>` per test, in file order. */
	outcomes: string[];
	reads: string;
	seconds: number;
	snapshot: string;
}

interface Plan {
	/** What Playwright is asked to run instead of the whole spec. */
	target?: string;
	args?: string[];
	env?: Record<string, string>;
	/** Sent as soon as the first test has finished. */
	signal?: 'SIGKILL' | 'SIGINT';
	/** Report directory of an earlier, complete run that is already in place. */
	after?: string;
}

const argumentAfter = (flag: string, fallback: string) => {
	const at = process.argv.indexOf(flag);
	return at === -1 ? fallback : process.argv[at + 1];
};
const spec = process.argv[2];
const runs = Number(argumentAfter('--runs', '5'));
const workspace = mkdtempSync(join(tmpdir(), 'browser-repeat-'));

const firstTestLine = () =>
	readFileSync(join(ROOT, spec), 'utf8')
		.split('\n')
		.findIndex((line) => /^\s*test\(/.test(line)) + 1;

function readAttempt(directory: string, run: string, seconds: number): Attempt {
	const path = join(directory, 'playwright.json');
	const report = existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as RunReport) : null;
	const refused = reportProblems(report, 'playwright', run);
	const module = report?.modules.find(({ file }) => file === spec);
	const result =
		module && aggregate(module, undefined, { interrupted: false, unhandledErrors: report.unhandledErrors });
	return {
		refused,
		outcomes: (module?.tests ?? []).map((test) => `${test.path.join(' > ')}: ${test.state}`),
		reads: refused.length > 0 ? 'refused' : (result?.result ?? 'not-run'),
		seconds,
		snapshot: JSON.stringify(report?.snapshot ?? {}),
	};
}

function attempt(name: string, plan: Plan = {}): Promise<Attempt> {
	const directory = join(workspace, name);
	mkdirSync(directory);
	if (plan.after) cpSync(plan.after, directory, { recursive: true });
	const run = randomUUID();
	const started = performance.now();
	const child = spawn(
		join(ROOT, 'node_modules', '.bin', 'playwright'),
		['test', plan.target ?? spec, '--output', join(directory, 'results'), ...(plan.args ?? [])],
		{
			cwd: ROOT,
			detached: true,
			env: { ...process.env, ...plan.env, V10R_EVIDENCE_REPORT_DIR: directory, V10R_EVIDENCE_RUN_ID: run },
		},
	);
	let printed = '';
	let signalled = false;
	child.stderr.resume();
	child.stdout.on('data', (chunk) => {
		printed += chunk;
		if (!plan.signal || signalled || !child.pid || !FIRST_TEST_DONE.test(printed)) return;
		signalled = true;
		process.kill(plan.signal === 'SIGKILL' ? -child.pid : child.pid, plan.signal);
	});
	return new Promise((resolve, reject) => {
		child.on('error', reject);
		child.on('close', () => {
			if (plan.signal && !signalled) return reject(new Error(`${name}: the run ended before it could be stopped`));
			resolve(readAttempt(directory, run, (performance.now() - started) / 1000));
		});
	});
}

if (!spec || !existsSync(join(ROOT, spec)) || !(runs >= 1) || !process.env.PLAYWRIGHT_BASE_URL) {
	console.error(
		'usage: PLAYWRIGHT_BASE_URL=<running app> bun scripts/patterns/browser-repeat.ts <spec> [--runs n] [--incomplete]',
	);
	process.exit(2);
}

const problems: string[] = [];
const complete: Attempt[] = [];
for (let index = 1; index <= runs; index++) {
	const done = await attempt(`run-${index}`);
	complete.push(done);
	console.log(`run ${index}: ${done.reads}, ${done.outcomes.length} tests, ${done.seconds.toFixed(1)} s`);
	for (const line of [...done.refused, ...done.outcomes.filter((outcome) => !outcome.endsWith(': passed'))])
		console.log(`  ${line}`);
	if (done.reads !== 'passed') problems.push(`run ${index} reads ${done.reads}`);
	if (done.outcomes.join() !== complete[0].outcomes.join()) problems.push(`run ${index} differs from run 1`);
	if (done.snapshot !== complete[0].snapshot) problems.push(`the files behind run ${index} are not those of run 1`);
}

if (process.argv.includes('--incomplete')) {
	const planted: [string, Plan][] = [
		['name-filter', { args: ['--grep', 'dock'] }],
		['one-line', { target: `${spec}:${firstTestLine()}` }],
		['filter-after-a-complete-run', { args: ['--grep', 'dock'], after: join(workspace, 'run-1') }],
		['out-of-time', { args: ['--global-timeout=6000'] }],
		['killed', { signal: 'SIGKILL' }],
		['killed-after-a-complete-run', { signal: 'SIGKILL', after: join(workspace, 'run-1') }],
		['interrupted', { signal: 'SIGINT' }],
		['stopped-at-first-failure', { args: ['--max-failures=1'], env: { PLAYWRIGHT_BASE_URL: UNUSED_ADDRESS } }],
	];
	for (const [name, plan] of planted) {
		const early = await attempt(name, plan);
		console.log(`${name}: ${early.reads}${early.refused.length > 0 ? ` (${early.refused.join('; ')})` : ''}`);
		if (early.reads === 'passed') problems.push(`${name} reads as a pass`);
	}
}

console.log(problems.length === 0 ? 'repeatable: every run agrees' : `not repeatable:\n  ${problems.join('\n  ')}`);
console.log(`reports: ${workspace}`);
process.exit(problems.length === 0 ? 0 : 1);
