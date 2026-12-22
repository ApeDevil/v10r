import { writeFileSync } from 'node:fs';
import { formatBytes, NETWORK_PROFILES, type NetworkProfile, SERIES, type SeriesId } from './matrix.ts';
import {
	type NoiseRule,
	rankVerdicts,
	relativeDifference,
	type Spread,
	type StrategyVerdict,
	spread,
} from './statistics.ts';
import { breakEvenUnusedDecodedBytes, fitLine, type ModelCoefficients, predict } from './transfer-model.ts';
import { type RunLog, readRunLog, type TrialRecord } from './trial-record.ts';

const STRATEGY_ORDER = ['eager', 'lazy', 'adaptive', 'hybrid'];

type MetricKind = 'bytes' | 'time' | 'count';

interface MetricDefinition {
	key: keyof TrialRecord;
	title: string;
	kind: MetricKind;
	label: 'observed' | 'observed, indicative';
}

const METRICS: MetricDefinition[] = [
	{ key: 'initialTransfer', title: 'initial bytes', kind: 'bytes', label: 'observed' },
	{ key: 'totalTransfer', title: 'total bytes', kind: 'bytes', label: 'observed' },
	{ key: 'readyMs', title: 'startup ms', kind: 'time', label: 'observed' },
	{ key: 'firstUseSum', title: 'first-use wait ms (sum)', kind: 'time', label: 'observed' },
	{ key: 'repeatMedianMs', title: 'repeat use ms (median)', kind: 'time', label: 'observed' },
	{ key: 'sessionWaitMs', title: 'session wait ms', kind: 'time', label: 'observed' },
	{ key: 'idleTicks', title: 'idle callbacks', kind: 'count', label: 'observed' },
	{ key: 'idleTaskMs', title: 'idle task ms', kind: 'time', label: 'observed, indicative' },
	{ key: 'activeAtEnd', title: 'active instances at end', kind: 'count', label: 'observed' },
	{ key: 'reusedRequests', title: 'responses reused from cache', kind: 'count', label: 'observed' },
	{ key: 'heapMb', title: 'JS heap MB after GC', kind: 'count', label: 'observed, indicative' },
];

const HIGHER_IS_BETTER = new Set<keyof TrialRecord>(['reusedRequests']);

export interface CellSummary {
	pointId: string;
	series: string;
	profile: NetworkProfile;
	cache: string;
	parameters: Record<string, string | number>;
	parity: 'equal' | 'differs';
	invalidTrials: number;
	repeatedTrials: number;
	metrics: Record<string, { spreads: Record<string, Spread | null>; verdicts: Record<string, StrategyVerdict> }>;
	strategyWins: Record<string, string[]>;
}

function parameters(trial: TrialRecord): Record<string, string | number> {
	const { world, workload } = trial.point;
	return {
		available: world.available,
		used: workload.used,
		featureBytes: world.featureBytes,
		sharedFraction: world.sharedFraction,
		initWork: world.initWork,
		switching: workload.switching,
		locality: workload.locality,
		steps: workload.steps,
		common: world.commonCount,
	};
}

export function aaNoise(log: RunLog): Record<string, number> {
	const result: Record<string, number> = {};
	const noise = log.trials.filter((trial) => trial.series === 'noise' && trial.valid);
	for (const profile of Object.keys(NETWORK_PROFILES)) {
		let worst = 0;
		for (const pointId of new Set(noise.filter((t) => t.profile === profile).map((t) => t.pointId))) {
			for (const metric of METRICS.filter((m) => m.kind === 'time')) {
				const a = noise
					.filter((t) => t.pointId === pointId && t.strategy === 'eager')
					.map((t) => Number(t[metric.key]));
				const b = noise
					.filter((t) => t.pointId === pointId && t.strategy === 'eager-again')
					.map((t) => Number(t[metric.key]));
				if (a.length && b.length && Math.max(spread(a).median, spread(b).median) > 20)
					worst = Math.max(worst, relativeDifference(spread(a), spread(b)));
			}
		}
		result[profile] = worst;
	}
	return result;
}

function ruleFor(kind: MetricKind, profile: NetworkProfile, aa: Record<string, number>): NoiseRule {
	if (kind === 'bytes') return { relative: 0.01, absolute: 512 };
	if (kind === 'count') return { relative: 0.1, absolute: 1 };
	return { relative: Math.max(0.05, aa[profile] ?? 0), absolute: 2 };
}

export function summarize(log: RunLog): { cells: CellSummary[]; aa: Record<string, number> } {
	const aa = aaNoise(log);
	const byPoint = new Map<string, TrialRecord[]>();
	for (const trial of log.trials) {
		if (trial.strategy === 'warmup' || trial.series === 'noise') continue;
		byPoint.set(trial.pointId, [...(byPoint.get(trial.pointId) ?? []), trial]);
	}
	const cells: CellSummary[] = [];
	for (const [pointId, trials] of byPoint) {
		const valid = trials.filter((trial) => trial.valid);
		const first = trials[0];
		const metrics: CellSummary['metrics'] = {};
		const strategyWins: Record<string, string[]> = {};
		for (const metric of METRICS) {
			const spreads: Record<string, Spread | null> = {};
			for (const strategy of STRATEGY_ORDER) {
				const values = valid.filter((t) => t.strategy === strategy).map((t) => Number(t[metric.key]));
				const sign = HIGHER_IS_BETTER.has(metric.key) ? -1 : 1;
				spreads[strategy] = values.length ? spread(values.map((v) => v * sign)) : null;
			}
			const verdicts = rankVerdicts(spreads, ruleFor(metric.kind, first.profile, aa));
			if (HIGHER_IS_BETTER.has(metric.key))
				for (const strategy of STRATEGY_ORDER) {
					const s = spreads[strategy];
					if (s) spreads[strategy] = { ...s, median: -s.median, q1: -s.q3, q3: -s.q1, min: -s.max, max: -s.min };
				}
			metrics[metric.key] = { spreads, verdicts };
			for (const [strategy, verdict] of Object.entries(verdicts))
				if (verdict === 'wins') strategyWins[strategy] = [...(strategyWins[strategy] ?? []), metric.title];
		}
		cells.push({
			pointId,
			series: first.series,
			profile: first.profile,
			cache: first.cache,
			parameters: parameters(first),
			parity: [...new Set(valid.map((t) => t.trial))].every(
				(trial) => new Set(valid.filter((t) => t.trial === trial).map((t) => t.digest)).size <= 1,
			)
				? 'equal'
				: 'differs',
			invalidTrials: trials.length - valid.length,
			repeatedTrials: trials.length - new Set(trials.map((t) => `${t.strategy}:${t.trial}`)).size,
			metrics,
			strategyWins,
		});
	}
	return { cells, aa };
}

export function fitCoefficients(log: RunLog): ModelCoefficients {
	const eagerN0 = log.trials.filter(
		(t) => t.valid && t.strategy === 'eager' && t.profile === 'N0' && t.cache === 'cold' && t.series !== 'noise',
	);
	const line = fitLine(eagerN0.map((t) => ({ x: t.totalDecoded / 1000, y: t.readyMs })));
	const transfers = log.trials.filter(
		(t) => t.valid && t.strategy === 'eager' && t.cache === 'cold' && t.totalDecoded > 0,
	);
	const gzipRatio = transfers.length
		? transfers.reduce((sum, t) => sum + t.serverBodyBytes / t.totalDecoded, 0) / transfers.length
		: 0.26;
	return { evalMsPerDecodedKb: Math.max(0, line.slope), fixedStartupMs: Math.max(0, line.intercept), gzipRatio };
}

function cellValue(cell: CellSummary, metric: string, strategy: string): number | null {
	return cell.metrics[metric]?.spreads[strategy]?.median ?? null;
}

function modelCheck(cells: CellSummary[], coefficients: ModelCoefficients) {
	const rows: { pointId: string; metric: string; measured: number; predicted: number; error: number }[] = [];
	for (const cell of cells) {
		if (cell.cache !== 'cold' || cell.profile === 'N0') continue;
		const p = cell.parameters;
		const prediction = predict(
			{
				profile: cell.profile,
				available: Number(p.available),
				used: Number(p.used),
				featureBytes: Number(p.featureBytes),
				sharedFraction: Number(p.sharedFraction),
				contextSize: Math.min(5, Number(p.available)),
			},
			coefficients,
		);
		for (const [metric, strategy, predicted] of [
			['readyMs', 'eager', prediction.eagerReadyMs],
			['readyMs', 'lazy', prediction.lazyReadyMs],
			['firstUseSum', 'lazy', prediction.lazySessionWaitMs - prediction.lazyReadyMs],
		] as const) {
			const measured = cellValue(cell, metric, strategy);
			if (measured !== null && measured > 0)
				rows.push({
					pointId: cell.pointId,
					metric: `${strategy} ${metric}`,
					measured,
					predicted,
					error: (predicted - measured) / measured,
				});
		}
	}
	return rows;
}

function kb(bytes: number | null): string {
	return bytes === null ? 'unknown' : (bytes / 1000).toFixed(bytes < 10_000 ? 2 : 1);
}

function ms(value: number | null): string {
	return value === null ? 'unknown' : value < 10 ? value.toFixed(1) : Math.round(value).toString();
}

function mark(verdict: StrategyVerdict | undefined): string {
	if (verdict === 'wins') return ' ✔';
	if (verdict === 'loses') return ' ✘';
	if (verdict === 'inconclusive') return ' ≈';
	return '';
}

function formatCell(cell: CellSummary, metric: MetricDefinition, strategy: string): string {
	const value = cellValue(cell, metric.key, strategy);
	const text =
		metric.kind === 'bytes'
			? kb(value)
			: metric.kind === 'time'
				? ms(value)
				: value === null
					? 'unknown'
					: String(+value.toFixed(1));
	return `${text}${mark(cell.metrics[metric.key]?.verdicts[strategy])}`;
}

function describePoint(cell: CellSummary): string {
	const p = cell.parameters;
	const parts = [`${p.available}/${p.used}`, formatBytes(Number(p.featureBytes))];
	if (cell.series === 'sharing') parts.push(`${Math.round(Number(p.sharedFraction) * 100)} % shared`);
	if (cell.series === 'init') parts.push(`init ${p.initWork} units`);
	if (cell.series === 'switching') parts.push(String(p.switching));
	if (cell.series === 'locality') parts.push(String(p.locality));
	if (cell.series === 'session') parts.push(`${p.steps} steps`);
	if (cell.series === 'cache') parts.push(cell.cache);
	return parts.join(', ');
}

const MODEL_ONLY_POINTS: { profile: NetworkProfile; available: number; used: number; featureBytes: number }[] = [
	{ profile: 'N1', available: 100, used: 5, featureBytes: 1_000_000 },
	{ profile: 'N2', available: 100, used: 5, featureBytes: 1_000_000 },
	{ profile: 'N1', available: 100, used: 5, featureBytes: 5_000_000 },
	{ profile: 'N2', available: 100, used: 5, featureBytes: 5_000_000 },
	{ profile: 'N1', available: 100, used: 100, featureBytes: 1_000_000 },
	{ profile: 'N2', available: 100, used: 100, featureBytes: 1_000_000 },
];

const TABLE_METRICS = ['initialTransfer', 'totalTransfer', 'readyMs', 'firstUseSum', 'sessionWaitMs', 'idleTicks'];

export function renderReport(log: RunLog, sources: string[]): string {
	const { cells, aa } = summarize(log);
	const coefficients = fitCoefficients(log);
	const environment = log.trials[0]?.environment;
	const lines: string[] = [];
	const add = (...more: string[]) => lines.push(...more);
	add(
		'# AFS-09 break-even results (generated)',
		'',
		`Generated by \`bun scripts/afs/break-even/report.ts\` from ${sources.map((s) => `\`${s}\``).join(', ')}. Do not edit by hand; the method and the reading of these numbers are in [README.md](../README.md).`,
		'',
		`Run: commit ${environment?.sha.slice(0, 7)}, Chromium ${environment?.chromium}, ${environment?.runtime}, ${environment?.os}, ${environment?.cpu} × ${environment?.cores}, seed ${environment?.seed}. ${log.trials.filter((t) => t.strategy !== 'warmup').length} measured trials, ${log.trials.filter((t) => !t.valid).length} invalid, ${log.skipped.length} points skipped as over the per-trial time budget.`,
		'',
		'Every number is a median over trials in a fresh browser context. ✔ wins (better than every other strategy beyond the noise floor, interquartile ranges apart), ≈ inconclusive (the best, or not separable from the best), ✘ loses (worse than the best beyond the noise floor). Bytes are browser-reported transfer sizes (gzip, headers included) and are observed; times are observed under the stated profile, and the N1 and N2 profiles are simulated network and CPU conditions.',
		'',
		'## Noise floor (A/A, eager against eager)',
		'',
		'| Profile | Largest relative median difference of a time metric |',
		'|---|---|',
		...Object.entries(aa).map(([profile, value]) => `| ${profile} | ${(value * 100).toFixed(1)} % |`),
		'',
		'A time difference counts only when it exceeds the larger of 5 % and this figure, and 2 ms. Bytes need 1 % and 512 B; counts 10 % and 1.',
		'',
	);
	add(
		'## Overview: points won, tied for best and lost',
		'',
		`Over all ${cells.length} measured points. "Tied" counts points where the strategy is the best or not separable from it.`,
		'',
		'| Metric | eager | lazy | adaptive | hybrid |',
		'|---|---|---|---|---|',
	);
	for (const metric of METRICS.filter((m) => TABLE_METRICS.includes(m.key))) {
		const tally = STRATEGY_ORDER.map((strategy) => {
			const verdicts = cells.map((cell) => cell.metrics[metric.key]?.verdicts[strategy]);
			const count = (v: StrategyVerdict) => verdicts.filter((verdict) => verdict === v).length;
			return `${count('wins')} won · ${count('inconclusive')} tied · ${count('loses')} lost`;
		});
		add(`| ${metric.title} | ${tally.join(' | ')} |`);
	}
	add('');
	for (const series of Object.keys(SERIES) as SeriesId[]) {
		const seriesCells = cells.filter((cell) => cell.series === series);
		if (seriesCells.length === 0) continue;
		add(
			`## ${SERIES[series]}`,
			'',
			'| Point | Profile | Metric | eager | lazy | adaptive | hybrid |',
			'|---|---|---|---|---|---|---|',
		);
		const ordered = [...seriesCells].sort(
			(a, b) =>
				a.profile.localeCompare(b.profile) ||
				Number(a.parameters.available) - Number(b.parameters.available) ||
				Number(a.parameters.used) - Number(b.parameters.used) ||
				Number(a.parameters.featureBytes) - Number(b.parameters.featureBytes) ||
				a.pointId.localeCompare(b.pointId),
		);
		for (const cell of ordered)
			for (const metric of METRICS.filter((m) => TABLE_METRICS.includes(m.key)))
				add(
					`| ${describePoint(cell)} | ${cell.profile} | ${metric.title}${metric.kind === 'bytes' ? ' (KB)' : ''} | ${STRATEGY_ORDER.map((s) => formatCell(cell, metric, s)).join(' | ')} |`,
				);
		const skipped = log.skipped.filter((s) => s.series === series);
		if (skipped.length)
			add(
				'',
				`Not measured (over the per-trial time budget; see the model section): ${skipped.map((s) => `\`${s.pointId}\``).join(', ')}.`,
			);
		const differing = seriesCells.filter((cell) => cell.parity !== 'equal');
		add(
			'',
			differing.length
				? `Task parity FAILED in: ${differing.map((c) => c.pointId).join(', ')}.`
				: 'Task parity: in every trial of every point, all four strategies produced the same result digest.',
			'',
		);
	}
	add(
		'## Cleanup, cache reuse and memory (all points)',
		'',
		'| Point | Profile | Metric | eager | lazy | adaptive | hybrid |',
		'|---|---|---|---|---|---|---|',
	);
	for (const cell of cells.filter((c) => ['session', 'switching', 'cache'].includes(c.series)))
		for (const metric of METRICS.filter((m) =>
			['activeAtEnd', 'idleTaskMs', 'repeatMedianMs', 'reusedRequests', 'heapMb'].includes(m.key),
		))
			add(
				`| ${cell.series}: ${describePoint(cell)} | ${cell.profile} | ${metric.title} (${metric.label}) | ${STRATEGY_ORDER.map((s) => formatCell(cell, metric, s)).join(' | ')} |`,
			);
	add('');
	const loaderBytes = new Map<string, number[]>();
	for (const trial of log.trials.filter((t) => t.valid && t.series === 'counts'))
		loaderBytes.set(`${trial.point.world.available}:${trial.strategy}`, [trial.runtimeBytes]);
	add(
		'## Loader overhead',
		'',
		'Runtime module size (uncompressed bytes; it carries the chunk manifest) by available count, from the counts series, and the loader bookkeeping time per session.',
		'',
		'| Available | eager | lazy | adaptive | hybrid |',
		'|---|---|---|---|---|',
	);
	for (const available of [2, 10, 50, 100])
		add(
			`| ${available} | ${STRATEGY_ORDER.map((s) => loaderBytes.get(`${available}:${s}`)?.[0] ?? 'unknown').join(' | ')} |`,
		);
	const loaderMs = STRATEGY_ORDER.map((s) => {
		const values = log.trials.filter((t) => t.valid && t.strategy === s).map((t) => t.loaderMs);
		if (!values.length) return 'unknown';
		const range = spread(values);
		return `${range.median.toFixed(2)} [${range.max.toFixed(2)}]`;
	});
	add(
		'',
		`Loader bookkeeping time per session, median [largest] ms. Only adaptive does work there (prefetch scheduling and suspension, including disposing instances); for the others the figure is timer and collection noise: ${STRATEGY_ORDER.map((s, i) => `${s} ${loaderMs[i]}`).join(', ')}.`,
		'',
	);

	const check = modelCheck(cells, coefficients);
	const errors = check.map((row) => Math.abs(row.error)).sort((a, b) => a - b);
	add(
		'## Model (inferred, not measured)',
		'',
		`Fitted from the N0 eager cold trials: evaluation ${coefficients.evalMsPerDecodedKb.toFixed(4)} ms per decoded KB at CPU 1×, fixed startup ${coefficients.fixedStartupMs.toFixed(1)} ms, gzip ratio ${coefficients.gzipRatio.toFixed(3)} (server body bytes over decoded bytes). The model adds three startup round trips, one round trip per lazily fetched chunk plus one per first shared dependency, transfer at the profile's bandwidth and evaluation scaled by its CPU rate. It ignores HTTP/2 multiplexing limits, TCP slow start and initialization work (equal for every strategy).`,
		'',
		`Checked against ${check.length} measured N1/N2 values: median absolute error ${errors.length ? (errors[Math.floor(errors.length / 2)] * 100).toFixed(0) : 'unknown'} %, largest ${errors.length ? (errors[errors.length - 1] * 100).toFixed(0) : 'unknown'} %.`,
		'',
		'| Profile | Break-even unused code (KB gzip) per extra lazy request on the critical path |',
		'|---|---|',
		...(['N1', 'N2'] as const).map(
			(profile) =>
				`| ${profile} | ${((breakEvenUnusedDecodedBytes(profile, 1, coefficients) * coefficients.gzipRatio) / 1000).toFixed(1)} |`,
		),
		'',
		'Predictions for points not measured: the one point over the time budget, then larger combinations the matrix leaves out (model only, 20 % shared, contexts of five):',
		'',
		'| Point | Profile | eager startup ms | lazy startup ms | lazy first-use wait ms | eager session wait ms | lazy session wait ms |',
		'|---|---|---|---|---|---|---|',
	);
	const modelOnly = [
		...log.skipped.map((skipped) => {
			const [, counts, size] = skipped.pointId.split(':');
			const [available, used] = counts.split('/').map(Number);
			const featureBytes =
				Number.parseFloat(size) * (size.endsWith('MB') ? 1_000_000 : size.endsWith('KB') ? 1_000 : 1);
			return { label: `\`${skipped.pointId}\``, profile: skipped.profile, available, used, featureBytes };
		}),
		...MODEL_ONLY_POINTS.map((point) => ({
			...point,
			label: `${point.available}/${point.used}, ${formatBytes(point.featureBytes)}`,
		})),
	];
	for (const point of modelOnly) {
		const p = predict({ ...point, sharedFraction: 0.2, contextSize: Math.min(5, point.available) }, coefficients);
		add(
			`| ${point.label} | ${point.profile} | ${ms(p.eagerReadyMs)} | ${ms(p.lazyReadyMs)} | ${ms(p.lazySessionWaitMs - p.lazyReadyMs)} | ${ms(p.eagerSessionWaitMs)} | ${ms(p.lazySessionWaitMs)} |`,
		);
	}
	add('');
	return lines.join('\n');
}

function main() {
	const sources = process.argv.slice(2).filter((arg) => !arg.startsWith('--'));
	const outIndex = process.argv.indexOf('--out');
	const out = outIndex >= 0 ? process.argv[outIndex + 1] : 'scripts/afs/break-even/results/report.md';
	const inputs = sources.filter((s) => s !== out);
	const log = readRunLog(...inputs);
	writeFileSync(out, renderReport(log, inputs));
}

if (import.meta.main) main();
