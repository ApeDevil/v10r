#!/usr/bin/env bun
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { cpus, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import {
	COMPARED_ARMS,
	type ComparedArm,
	type ExternalComparison,
} from '../../../src/lib/server/perf/external-comparison.ts';
import { comparisonSourcesDigest } from '../../../src/lib/server/perf/external-comparison-sources.ts';
import { type ArmObservation, REPETITIONS } from './observe-arm.ts';

const FIXTURE = import.meta.dir;
const REPOSITORY = resolve(FIXTURE, '../../..');
const PERF = join(REPOSITORY, 'src/lib/server/perf');
const RECORD = join(PERF, 'external-comparison.json');
const ALTERNATIVE = 'cockatiel';
const RESAMPLES = 10_000;

const processesPerArm = Number(process.argv[process.argv.indexOf('--processes') + 1]) || 20;
const writing = process.argv.includes('--write');

const ARM_SOURCES: Record<ComparedArm, { path: string; name: string }> = {
	unprotected: { path: join(PERF, 'external-comparison.ts'), name: 'unprotectedArm' },
	velociraptor: { path: join(PERF, 'velociraptor-arm.ts'), name: 'velociraptorArm' },
	cockatiel: { path: join(FIXTURE, 'cockatiel-arm.ts'), name: 'cockatielArm' },
};

function installedAlternative(): ExternalComparison['alternative'] {
	const manifestPath = join(FIXTURE, 'node_modules', ALTERNATIVE, 'package.json');
	if (!existsSync(manifestPath)) {
		console.error(`Install the pinned alternative first: bun install --frozen-lockfile --cwd ${FIXTURE}`);
		process.exit(1);
	}
	const { version, license } = JSON.parse(readFileSync(manifestPath, 'utf8'));
	const integrity = readFileSync(join(FIXTURE, 'bun.lock'), 'utf8').match(/"(sha512-[^"]+)"/)?.[1];
	if (!integrity) throw new Error('bun.lock states no integrity for the alternative');
	return { name: ALTERNATIVE, version, license, integrity };
}

async function bundleArm(arm: ComparedArm, directory: string): Promise<string> {
	const entry = join(directory, `${arm}.ts`);
	const { path, name } = ARM_SOURCES[arm];
	writeFileSync(
		entry,
		`import { observeArm } from ${JSON.stringify(join(FIXTURE, 'observe-arm.ts'))};\n` +
			`import { ${name} } from ${JSON.stringify(path)};\nawait observeArm(${name});\n`,
	);
	const built = await Bun.build({
		entrypoints: [entry],
		outdir: directory,
		naming: `${arm}.mjs`,
		target: 'node',
		plugins: [
			{
				name: 'no-shared-tier',
				setup(build) {
					build.onResolve({ filter: /^\$app\/env\/private$/ }, () => ({ path: 'private', namespace: 'empty-env' }));
					build.onLoad({ filter: /.*/, namespace: 'empty-env' }, () => ({
						loader: 'js',
						contents: [
							'UPSTASH_REDIS_REST_URL',
							'UPSTASH_REDIS_REST_TOKEN',
							'VERCEL',
							'FLY_APP_NAME',
							'RAILWAY_ENVIRONMENT',
						]
							.map((name) => `export const ${name} = '';`)
							.join('\n'),
					}));
				},
			},
		],
	});
	if (!built.success) throw new AggregateError(built.logs, `could not bundle ${arm}`);
	return join(directory, `${arm}.mjs`);
}

function shuffled<T>(values: readonly T[]): T[] {
	const order = [...values];
	for (let i = order.length - 1; i > 0; i--) {
		const j = Math.floor(Math.random() * (i + 1));
		[order[i], order[j]] = [order[j], order[i]];
	}
	return order;
}

const quantile = (sorted: number[], q: number) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];

function median(values: number[]): number {
	const sorted = [...values].sort((a, b) => a - b);
	const middle = sorted.length >> 1;
	return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

const resample = (values: number[]) => values.map(() => values[Math.floor(Math.random() * values.length)]);

function interval(statistic: () => number): { low: number; high: number } {
	const draws = Array.from({ length: RESAMPLES }, statistic).sort((a, b) => a - b);
	return { low: quantile(draws, 0.025), high: quantile(draws, 0.975) };
}

const rounded = (value: number, digits: number) => Number(value.toFixed(digits));

function sameInEveryProcess<T>(arm: ComparedArm, observations: ArmObservation[], pick: (seen: ArmObservation) => T): T {
	const distinct = new Set(observations.map((seen) => JSON.stringify(pick(seen))));
	if (distinct.size > 1) throw new Error(`${arm} behaved differently between processes: ${[...distinct].join('\n')}`);
	return pick(observations[0]);
}

const alternative = installedAlternative();
const directory = mkdtempSync(join(tmpdir(), 'external-comparison-'));
try {
	const bundles = {} as Record<ComparedArm, string>;
	for (const arm of COMPARED_ARMS) bundles[arm] = await bundleArm(arm, directory);

	const seen: Record<ComparedArm, ArmObservation[]> = { unprotected: [], velociraptor: [], cockatiel: [] };
	for (let round = 0; round < processesPerArm; round++) {
		for (const arm of shuffled(COMPARED_ARMS)) {
			seen[arm].push(JSON.parse(execFileSync('node', [bundles[arm]], { encoding: 'utf8' })));
		}
		console.log(`round ${round + 1} of ${processesPerArm}`);
	}

	const forEveryArm = <T>(build: (arm: ComparedArm) => T) =>
		Object.fromEntries(COMPARED_ARMS.map((arm) => [arm, build(arm)])) as Record<ComparedArm, T>;
	const paths = Object.keys(seen.velociraptor[0].nanosecondsPerCall);

	const comparison: ExternalComparison = {
		recordedAt: new Date().toISOString(),
		revision: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: REPOSITORY, encoding: 'utf8' }).trim(),
		sourcesDigest: comparisonSourcesDigest(REPOSITORY),
		environment: {
			node: execFileSync('node', ['--version'], { encoding: 'utf8' }).trim(),
			platform: `${process.platform}-${process.arch}`,
			cpu: cpus()[0]?.model ?? 'unknown',
			logicalCpus: cpus().length,
		},
		alternative,
		repetitions: { processesPerArm, ...REPETITIONS },
		contracts: forEveryArm((arm) => sameInEveryProcess(arm, seen[arm], (one) => one.contracts)),
		differences: forEveryArm((arm) => sameInEveryProcess(arm, seen[arm], (one) => one.differences)),
		nanosecondsPerCall: paths.map((path) => {
			const samples = forEveryArm((arm) => seen[arm].map((one) => one.nanosecondsPerCall[path]));
			const addedCostRatio = (draw: (values: number[]) => number[]) => {
				const unguarded = median(draw(samples.unprotected));
				return (median(draw(samples.velociraptor)) - unguarded) / (median(draw(samples.cockatiel)) - unguarded);
			};
			const ratioRange = interval(() => addedCostRatio(resample));
			return {
				path,
				arms: forEveryArm((arm) => {
					const range = interval(() => median(resample(samples[arm])));
					return {
						median: rounded(median(samples[arm]), 0),
						low: rounded(range.low, 0),
						high: rounded(range.high, 0),
					};
				}),
				addedCostRatio: {
					ratio: rounded(
						addedCostRatio((values) => values),
						2,
					),
					low: rounded(ratioRange.low, 2),
					high: rounded(ratioRange.high, 2),
				},
			};
		}),
	};

	for (const arm of COMPARED_ARMS) {
		const met = comparison.contracts[arm].filter((contract) => contract.met).length;
		console.log(`${arm}: ${met} of ${comparison.contracts[arm].length} contracts met`);
		for (const missed of comparison.contracts[arm].filter((contract) => !contract.met)) console.log('  missed', missed);
		console.log('  differences', comparison.differences[arm]);
	}
	console.table(
		comparison.nanosecondsPerCall.map(({ path, arms, addedCostRatio: { ratio, low, high } }) => ({
			path,
			unprotected: arms.unprotected.median,
			velociraptor: arms.velociraptor.median,
			cockatiel: arms.cockatiel.median,
			ratio: `${ratio} (${low} to ${high})`,
		})),
	);
	if (writing) writeFileSync(RECORD, `${JSON.stringify(comparison, null, '\t')}\n`);
} finally {
	rmSync(directory, { recursive: true, force: true });
}
