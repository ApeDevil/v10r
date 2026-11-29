/**
 * Vitest reporter for the verification ledger (POE Slices 5–6).
 *
 * Added to the validation run (`bun run test`) beside the default reporter, so the evidence ledger is
 * built from the run that already happens — the suite never runs twice. It records what the runner
 * itself knows and the JSON reporter drops: the module, the exact suite hierarchy, the `fails` option
 * of each test, module and hook errors, the project (lane environment) and why the run ended.
 *
 * When the run starts it captures the execution snapshot of every vitest-lane evidence (declaration,
 * scope, content identity, covered invariant digests — `run-report.ts`) and immediately writes a
 * `running` report under a fresh run identity, replacing any earlier report. Only the end of the run
 * writes `finished`. So a run that crashes or is killed leaves a report that is refused, never an
 * older report that would look like this run's.
 *
 * Output: `<report dir>/vitest.json` (`reportPath`). `V10R_EVIDENCE_RUN_ID` sets the run identity
 * (`patterns:evidence --run` does, and then accepts only that run's report).
 */
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import type { Reporter, SerializedError, TestModule, TestRunEndReason, TestSuite } from 'vitest/node';
import type { ReportedModule } from '../../pattern-library/evidence/aggregate.ts';
import { laneOf } from '../../pattern-library/evidence/evidence-model.ts';
import { RUN_REPORT_FORMAT, type RunReport } from '../../pattern-library/evidence/run-report.ts';
import { declaredEvidence, evidenceSnapshots } from './evidence-inputs.ts';
import { writeReport } from './run-reports.ts';

const ROOT = join(import.meta.dirname, '..', '..');

const firstLine = (error: { message?: string } | SerializedError) => (error.message ?? String(error)).split('\n')[0];

function suitePath(parent: TestSuite | TestModule): string[] {
	const names: string[] = [];
	let current: TestSuite | TestModule = parent;
	while (current.type === 'suite') {
		names.unshift(current.name);
		current = current.parent;
	}
	return names;
}

export default class EvidenceReporter implements Reporter {
	private report: RunReport | null = null;

	onInit(vitest: { version: string; config: { testNamePattern?: unknown } }): void {
		const report: RunReport = {
			format: RUN_REPORT_FORMAT,
			lane: 'vitest',
			run: process.env.V10R_EVIDENCE_RUN_ID ?? randomUUID(),
			status: 'running',
			startedAt: new Date().toISOString(),
			runner: `vitest ${vitest.version}`,
			runtime: `node ${process.versions.node}${process.versions.bun ? ` · bun ${process.versions.bun}` : ''}`,
			platform: `${process.platform}-${process.arch}`,
			filtered:
				Boolean(vitest.config.testNamePattern) ||
				process.argv.slice(2).some((arg) => !arg.startsWith('-') && arg !== 'run'),
			unhandledErrors: [],
			snapshot: {},
			modules: [],
		};
		try {
			report.snapshot = evidenceSnapshots(
				ROOT,
				declaredEvidence(ROOT).filter((entry) => laneOf(entry) === 'vitest'),
			);
		} catch (cause) {
			// No snapshot → the report is refused when recorded; nothing of this run is bound.
			report.problem = `the execution snapshot could not be captured before the run: ${String(cause)}`;
		}
		this.report = report;
		writeReport(report);
	}

	onTestRunEnd(
		testModules: ReadonlyArray<TestModule>,
		unhandledErrors: ReadonlyArray<SerializedError>,
		reason: TestRunEndReason,
	): void {
		if (!this.report) return;
		const modules: ReportedModule[] = testModules.map((module) => {
			const errors = [...module.errors().map(firstLine)];
			for (const suite of module.children.allSuites())
				errors.push(...suite.errors().map((error) => `${suite.fullName}: ${firstLine(error)}`));
			const project = module.project.name;
			const environment = String(module.project.config.environment ?? 'node');
			return {
				file: module.relativeModuleId.replace(/^\//, ''),
				project,
				environments: project === 'db' ? [environment, 'pglite'] : [environment],
				state: module.state(),
				errors,
				tests: [...module.children.allTests()].map((test) => {
					const result = test.result();
					return {
						path: [...suitePath(test.parent), test.name],
						state: result.state,
						mode: test.options.mode,
						fails: test.options.fails === true,
						errors: (result.errors ?? []).map(firstLine),
					};
				}),
			};
		});
		writeReport({
			...this.report,
			status: 'finished',
			finishedAt: new Date().toISOString(),
			reason,
			unhandledErrors: unhandledErrors.map(firstLine),
			modules,
		});
	}
}
