/**
 * Playwright reporter for the verification ledger's `playwright` lane.
 *
 * Added to `playwright.config.ts` beside the list reporter, so the ledger reads the browser run that
 * already happens (`bun run test:browser`). Same contract as the Vitest reporter
 * (`evidence-reporter.ts`): when the run begins it captures the execution snapshot of every
 * playwright-lane evidence and writes a `running` report under a fresh run identity, replacing any
 * earlier one; only the end of the run writes `finished`. A crashed, killed or interrupted run is
 * refused when recorded.
 *
 * Mapping. A test's path is its describe titles and title (the project and file are dropped). A
 * `test.fail()` test is reported in Vitest's `.fails` convention: `fails: true`, and `passed` when
 * it failed as expected. Environments are `browser` plus the project name (`chromium`).
 *
 * A run that may have left out tests of a file (`--grep`, `file.spec.ts:12`, `test.only`, UI mode) or
 * that tested another machine writes no report and leaves the earlier one: Playwright does not say
 * which tests it dropped, so the file would read as if all of it had run (`unreportableBrowserRun`).
 *
 * The browser lane is not part of `validate` (it needs a running app): `patterns:evidence` records
 * a Playwright report when one exists and `--check` never requires one.
 */
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import type { FullConfig, FullResult, Reporter, Suite, TestCase, TestError } from '@playwright/test/reporter';
import type { ReportedModule, ReportedTest } from '../../pattern-library/evidence/aggregate.ts';
import { laneOf } from '../../pattern-library/evidence/evidence-model.ts';
import {
	RUN_REPORT_FORMAT,
	type RunReport,
	unreportableBrowserRun,
} from '../../pattern-library/evidence/run-report.ts';
import { declaredEvidence, evidenceSnapshots } from './evidence-inputs.ts';
import { writeReport } from './run-reports.ts';

const ROOT = join(import.meta.dirname, '..', '..');

const firstLine = (error: TestError) => (error.message ?? error.value ?? 'error').split('\n')[0];

function reportedTest(test: TestCase): ReportedTest {
	const last = test.results.at(-1);
	const fails = test.expectedStatus === 'failed';
	const outcome = test.outcome();
	const skipped = outcome === 'skipped' || last === undefined;
	// A flaky test (failed, then passed on retry) is a failure here: the config allows no retries anyway.
	const state: ReportedTest['state'] = skipped ? 'skipped' : outcome === 'expected' ? 'passed' : 'failed';
	const [, , , ...path] = test.titlePath();
	return {
		path,
		state,
		mode: test.expectedStatus === 'skipped' ? 'skip' : 'run',
		fails,
		errors: (last?.errors ?? []).map(firstLine),
	};
}

export default class PlaywrightEvidenceReporter implements Reporter {
	private report: RunReport | null = null;
	private root: Suite | null = null;
	private readonly errors: string[] = [];
	private readonly interactive: boolean;

	/** `_isTestServer` is Playwright's own mark on watch mode, UI mode and editor runs. */
	constructor(options: { _isTestServer?: boolean } = {}) {
		this.interactive = options._isTestServer === true;
	}

	onBegin(config: FullConfig, suite: Suite): void {
		const files = new Set(suite.allTests().map((test) => test.location.file));
		const refusal = unreportableBrowserRun({
			commandLine: process.argv.slice(2),
			greps: [config, ...config.projects].flatMap(({ grep, grepInvert }) => [grep, grepInvert]),
			baseURLs: config.projects.map(({ use }) => use.baseURL),
			sources: [...files].map((file) => readFileSync(file, 'utf8')),
			sharded: config.shard !== null,
			interactive: this.interactive,
		});
		if (refusal) {
			console.log(
				`[evidence] this run is not reported to the ledger: ${refusal}. An earlier report stays and is what patterns:evidence would record.`,
			);
			return;
		}
		this.root = suite;
		const report: RunReport = {
			format: RUN_REPORT_FORMAT,
			lane: 'playwright',
			run: process.env.V10R_EVIDENCE_RUN_ID ?? randomUUID(),
			status: 'running',
			startedAt: new Date().toISOString(),
			runner: `playwright ${config.version}`,
			runtime: `node ${process.versions.node}${process.versions.bun ? ` · bun ${process.versions.bun}` : ''}`,
			platform: `${process.platform}-${process.arch}`,
			filtered: process.argv.slice(2).some((arg) => !arg.startsWith('-') && arg !== 'test'),
			unhandledErrors: [],
			snapshot: {},
			modules: [],
		};
		try {
			report.snapshot = evidenceSnapshots(
				ROOT,
				declaredEvidence(ROOT).filter((entry) => laneOf(entry) === 'playwright'),
			);
		} catch (cause) {
			report.problem = `the execution snapshot could not be captured before the run: ${String(cause)}`;
		}
		this.report = report;
		writeReport(report);
	}

	onError(error: TestError): void {
		this.errors.push(firstLine(error));
	}

	onEnd(result: FullResult): void {
		if (!this.report || !this.root) return;
		const modules = new Map<string, ReportedModule>();
		for (const test of this.root.allTests()) {
			const file = relative(ROOT, test.location.file);
			const project = test.parent.project()?.name ?? 'chromium';
			const module = modules.get(file) ?? {
				file,
				project,
				environments: ['browser', project],
				state: 'passed',
				errors: [],
				tests: [],
			};
			const reported = reportedTest(test);
			module.tests.push(reported);
			if (reported.state === 'failed') module.state = 'failed';
			modules.set(file, module);
		}
		writeReport({
			...this.report,
			status: 'finished',
			finishedAt: new Date().toISOString(),
			// Playwright's end status: passed | failed | timedout | interrupted.
			reason: result.status === 'timedout' ? 'interrupted' : result.status,
			unhandledErrors: this.errors,
			modules: [...modules.values()],
		});
	}

	printsToStdio(): boolean {
		return false;
	}
}
