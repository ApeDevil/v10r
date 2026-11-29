/**
 * Vitest reporter for the verification ledger (POE Slice 5).
 *
 * Added to the validation run (`bun run test`) beside the default reporter, so the evidence ledger is
 * built from the run that already happens — the suite never runs twice. It records what the runner
 * itself knows and the JSON reporter drops: the module, the exact suite hierarchy, the `fails` option
 * of each test, module and hook errors, the project (lane environment) and why the run ended.
 *
 * Before any test runs it captures the content identity of every declared evidence, so a result is
 * bound to the source that was there when it started; `verify-evidence.ts` compares it with the
 * identity after the run and refuses to bind a result to files that changed underneath it.
 *
 * Output: `$V10R_EVIDENCE_REPORT`, default `node_modules/.cache/v10r/evidence-report.json`.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { Reporter, SerializedError, TestModule, TestRunEndReason, TestSuite } from 'vitest/node';
import type { ReportedModule } from '../../pattern-library/evidence/aggregate.ts';
import { declaredEvidence, evidenceIdentities } from './evidence-inputs.ts';

export type { ReportedModule, ReportedTest } from '../../pattern-library/evidence/aggregate.ts';

const ROOT = join(import.meta.dirname, '..', '..');
export const EVIDENCE_REPORT =
	process.env.V10R_EVIDENCE_REPORT ?? join(ROOT, 'node_modules', '.cache', 'v10r', 'evidence-report.json');

export interface EvidenceReport {
	format: 1;
	startedAt: string;
	finishedAt: string;
	reason: TestRunEndReason;
	runner: string;
	runtime: string;
	platform: string;
	/** True when the run was filtered (files or a name pattern): absent tests then mean "not selected". */
	filtered: boolean;
	unhandledErrors: string[];
	identitiesBefore: Record<string, { identity: string; missing: string[]; packages: Record<string, string> }>;
	modules: ReportedModule[];
}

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
	private startedAt = new Date().toISOString();
	private identitiesBefore: EvidenceReport['identitiesBefore'] = {};
	private filtered = false;
	private runner = 'vitest';

	onInit(vitest: { version: string; config: { testNamePattern?: unknown }; filenamePattern?: unknown }): void {
		this.startedAt = new Date().toISOString();
		this.runner = `vitest ${vitest.version}`;
		this.filtered =
			Boolean(vitest.config.testNamePattern) ||
			process.argv.slice(2).some((arg) => !arg.startsWith('-') && arg !== 'run');
		try {
			this.identitiesBefore = evidenceIdentities(ROOT, declaredEvidence(ROOT));
		} catch (cause) {
			// No identities → every observation of this run is recorded unbound.
			console.error(`[evidence-reporter] could not capture identities before the run: ${String(cause)}`);
		}
	}

	onTestRunEnd(
		testModules: ReadonlyArray<TestModule>,
		unhandledErrors: ReadonlyArray<SerializedError>,
		reason: TestRunEndReason,
	): void {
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
		const report: EvidenceReport = {
			format: 1,
			startedAt: this.startedAt,
			finishedAt: new Date().toISOString(),
			reason,
			runner: this.runner,
			runtime: `node ${process.versions.node}${process.versions.bun ? ` · bun ${process.versions.bun}` : ''}`,
			platform: `${process.platform}-${process.arch}`,
			filtered: this.filtered,
			unhandledErrors: unhandledErrors.map(firstLine),
			identitiesBefore: this.identitiesBefore,
			modules,
		};
		mkdirSync(dirname(EVIDENCE_REPORT), { recursive: true });
		writeFileSync(EVIDENCE_REPORT, `${JSON.stringify(report)}\n`);
	}
}
