/**
 * `test:mcp`: the `bun test` run of `mcp/`, recorded for the verification ledger.
 *
 * The stdio MCP server's tests run under Bun because the server they test is a Bun program. That is
 * a different runner, not an absence of testing: this wrapper IS the existing `test:mcp` execution
 * (nothing runs twice) and writes a `bun` lane report the same way the Vitest reporter does — the
 * execution snapshot and a `running` report before the run, `finished` with the parsed JUnit result
 * after it. `patterns:evidence` records it like any other lane.
 *
 * Limits (see `junit.ts`): Bun's JUnit report has no module-level errors and does not mark
 * `test.failing`. A declared file absent from the report is recorded as not loaded (never as "not in
 * this run"), and a file that uses `.failing` is refused as a pass.
 *
 * Exits with `bun test`'s own status, so the gate fails exactly when the tests do.
 */
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { laneOf } from '../../pattern-library/evidence/evidence-model.ts';
import {
	EXPECTED_FAILURE_UNREADABLE,
	FOCUSED_TESTS_UNREADABLE,
	modulesFromJunit,
} from '../../pattern-library/evidence/junit.ts';
import {
	holdsFocusedTest,
	RUN_REPORT_FORMAT,
	type RunReport,
	untracedBunFailure,
} from '../../pattern-library/evidence/run-report.ts';
import { declaredEvidence, evidenceSnapshots } from './evidence-inputs.ts';
import { REPORT_DIR, writeReport } from './run-reports.ts';

const ROOT = join(import.meta.dirname, '..', '..');
const BASE = 'mcp';
const passThrough = process.argv.slice(2);

const evidence = declaredEvidence(ROOT).filter((entry) => laneOf(entry) === 'bun');
const report: RunReport = {
	format: RUN_REPORT_FORMAT,
	lane: 'bun',
	run: process.env.V10R_EVIDENCE_RUN_ID ?? randomUUID(),
	status: 'running',
	startedAt: new Date().toISOString(),
	runner: `bun test ${Bun.version}`,
	runtime: `bun ${Bun.version}`,
	platform: `${process.platform}-${process.arch}`,
	filtered: passThrough.some((arg) => !arg.startsWith('-')),
	unhandledErrors: [],
	snapshot: evidenceSnapshots(ROOT, evidence),
	modules: [],
};
writeReport(report);

const junit = join(REPORT_DIR, `bun-junit-${report.run}.xml`);
const run = spawnSync('bun', ['test', '--reporter=junit', `--reporter-outfile=${junit}`, ...passThrough], {
	cwd: join(ROOT, BASE),
	stdio: 'inherit',
	env: process.env,
});
const status = run.status ?? 1;

if (!existsSync(junit)) {
	writeReport({
		...report,
		status: 'finished',
		finishedAt: new Date().toISOString(),
		reason: 'failed',
		problem: `bun test wrote no JUnit report (exit ${status}${run.signal ? `, ${run.signal}` : ''})`,
	});
	process.exit(status || 1);
}

const modules = modulesFromJunit(readFileSync(junit, 'utf8'), BASE);
rmSync(junit, { force: true });
for (const module of modules) {
	const path = join(ROOT, module.file);
	if (!existsSync(path)) continue;
	const source = readFileSync(path, 'utf8');
	if (/\b(?:test|it)\.failing\s*\(/.test(source)) module.errors.push(EXPECTED_FAILURE_UNREADABLE);
	if (holdsFocusedTest(source)) module.errors.push(FOCUSED_TESTS_UNREADABLE);
}
const problem = untracedBunFailure(status, modules);
if (!report.filtered) {
	for (const path of new Set(evidence.map((entry) => entry.path))) {
		if (modules.some((module) => module.file === path)) continue;
		modules.push({
			file: path,
			project: 'bun',
			environments: ['bun'],
			state: 'failed',
			errors: [`not in bun test's report (exit ${status}): the file did not load or has no tests`],
			tests: [],
		});
	}
}
writeReport({
	...report,
	status: 'finished',
	finishedAt: new Date().toISOString(),
	reason: status === 0 ? 'passed' : 'failed',
	modules,
	...(problem ? { problem } : {}),
});
process.exit(status);
