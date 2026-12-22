import { type BreakEvenPoint, pointId } from './matrix.ts';
import { spread } from './statistics.ts';
import type { TrialRecord } from './trial-record.ts';

interface Axis {
	series: string;
	read(point: BreakEvenPoint): number;
	write(point: BreakEvenPoint, value: number): BreakEvenPoint;
	midpoint(a: number, b: number): number;
	minimumGap(a: number, b: number): boolean;
}

const AXES: Axis[] = [
	{
		series: 'size',
		read: (point) => point.world.featureBytes,
		write: (point, value) => ({ ...point, world: { ...point.world, featureBytes: value } }),
		midpoint: (a, b) => Math.round(Math.sqrt(a * b) / 100) * 100,
		minimumGap: (a, b) => b / a >= 1.5,
	},
	{
		series: 'utilization',
		read: (point) => point.workload.used,
		write: (point, value) => ({ ...point, workload: { ...point.workload, used: value } }),
		midpoint: (a, b) => Math.round((a + b) / 2),
		minimumGap: (a, b) => b - a >= 2,
	},
	{
		series: 'available',
		read: (point) => point.world.available,
		write: (point, value) => ({
			...point,
			world: { ...point.world, available: value, commonCount: Math.min(value, Math.max(1, Math.round(value / 10))) },
		}),
		midpoint: (a, b) => Math.round(Math.sqrt(a * b)),
		minimumGap: (a, b) => b / a >= 1.5 && b - a >= 2,
	},
];

const DECIDING_METRICS = ['readyMs', 'sessionWaitMs'] as const;

function bestStrategy(trials: TrialRecord[], metric: (typeof DECIDING_METRICS)[number]): string {
	const byStrategy = new Map<string, number[]>();
	for (const trial of trials) {
		if (!trial.valid || trial.strategy === 'warmup') continue;
		byStrategy.set(trial.strategy, [...(byStrategy.get(trial.strategy) ?? []), trial[metric]]);
	}
	let best = '';
	let bestMedian = Number.POSITIVE_INFINITY;
	for (const [strategy, values] of byStrategy) {
		const median = spread(values).median;
		if (median < bestMedian) {
			bestMedian = median;
			best = strategy;
		}
	}
	return best;
}

export function refinementPoints(trials: TrialRecord[]): BreakEvenPoint[] {
	const additions = new Map<string, BreakEvenPoint>();
	for (const axis of AXES) {
		const groups = new Map<string, Map<number, TrialRecord[]>>();
		for (const trial of trials) {
			if (trial.series !== axis.series) continue;
			const value = axis.read(trial.point);
			const key = `${trial.profile}:${trial.cache}`;
			const group = groups.get(key) ?? new Map<number, TrialRecord[]>();
			group.set(value, [...(group.get(value) ?? []), trial]);
			groups.set(key, group);
		}
		for (const group of groups.values()) {
			const values = [...group.keys()].sort((a, b) => a - b);
			for (let i = 1; i < values.length; i++) {
				const [low, high] = [values[i - 1], values[i]];
				if (!axis.minimumGap(low, high)) continue;
				const lowTrials = group.get(low) ?? [];
				const changes = DECIDING_METRICS.some(
					(metric) => bestStrategy(lowTrials, metric) !== bestStrategy(group.get(high) ?? [], metric),
				);
				if (!changes) continue;
				const template = lowTrials[0].point;
				const refined = axis.write(template, axis.midpoint(low, high));
				const { id: _, ...rest } = refined;
				const point = { ...refined, id: pointId(rest) };
				additions.set(point.id, point);
			}
		}
	}
	const known = new Set(trials.map((trial) => trial.pointId));
	return [...additions.values()].filter((point) => !known.has(point.id));
}
