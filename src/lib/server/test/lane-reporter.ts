import { globSync } from 'node:fs';
import { normalize, resolve } from 'node:path';
import type { Reporter, TestModule, Vitest } from 'vitest/node';
import { counted, laneVerdict, type OptionalLane } from './lane-verdict.ts';

const withoutLine = (path: string) => path.replace(/:\d+$/, '');

/**
 * Says of every optional lane whether this run executed it, and fails a run that was asked for one
 * and left a test of it out, which vitest alone reports as success.
 */
export class LaneReporter implements Reporter {
	private vitest?: Vitest;

	constructor(
		private readonly lanes: readonly OptionalLane[],
		private readonly requested: readonly string[],
	) {}

	onInit(vitest: Vitest): void {
		this.vitest = vitest;
	}

	onTestRunEnd(modules: ReadonlyArray<TestModule>): void {
		if (!this.vitest) return;
		const { config, logger } = this.vitest;
		const paths = (this.vitest as { filenamePattern?: string[] }).filenamePattern ?? [];
		const isWholeRun = paths.length === 0 && !config.testNamePattern;
		const unmatchedPaths = paths.filter((path) => {
			const file = withoutLine(path);
			return !modules.some(
				({ moduleId }) => moduleId.includes(file) || moduleId.startsWith(resolve(config.root, file)),
			);
		});

		for (const lane of this.lanes) {
			if (!this.requested.includes(lane.name)) {
				const files = globSync(lane.files, { cwd: config.root }).map((file) => resolve(config.root, file));
				const isAskedFor = unmatchedPaths.some((path) =>
					files.some((file) => file.includes(normalize(withoutLine(path)))),
				);
				const summary = `${lane.name} lane: NOT REQUESTED, ${counted(files.length, 'test file')} not run (${lane.command})`;
				if (isAskedFor) {
					logger.error(summary);
					process.exitCode = 1;
				} else if (isWholeRun && files.length > 0) logger.log(summary);
				continue;
			}
			const verdict = laneVerdict({
				files: modules
					.filter((module) => module.project.name === lane.name)
					.map((module) => ({
						path: module.relativeModuleId,
						tests: [...module.children.allTests()].map((test) => ({ name: test.fullName, state: test.result().state })),
					})),
				unmatchedPaths,
				isFilteredByName: Boolean(config.testNamePattern),
			});
			logger[verdict.isProof ? 'log' : 'error'](`${lane.name} lane: ${verdict.summary}`);
			if (!verdict.isProof) process.exitCode = 1;
		}
	}
}
