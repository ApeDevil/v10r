export interface Spread {
	n: number;
	median: number;
	q1: number;
	q3: number;
	min: number;
	max: number;
}

export function quantile(sorted: readonly number[], q: number): number {
	if (sorted.length === 0) return Number.NaN;
	const position = (sorted.length - 1) * q;
	const lower = Math.floor(position);
	const upper = Math.ceil(position);
	return sorted[lower] + (sorted[upper] - sorted[lower]) * (position - lower);
}

export function spread(values: readonly number[]): Spread {
	const sorted = [...values].sort((a, b) => a - b);
	return {
		n: sorted.length,
		median: quantile(sorted, 0.5),
		q1: quantile(sorted, 0.25),
		q3: quantile(sorted, 0.75),
		min: sorted[0] ?? Number.NaN,
		max: sorted[sorted.length - 1] ?? Number.NaN,
	};
}

export type StrategyVerdict = 'wins' | 'loses' | 'inconclusive' | 'unknown';

export interface NoiseRule {
	relative: number;
	absolute: number;
}

export function noiseFloor(reference: Spread, rule: NoiseRule): number {
	return Math.max(rule.absolute, rule.relative * Math.abs(reference.median));
}

function separated(better: Spread, worse: Spread, floor: number): boolean {
	return worse.median - better.median > floor && better.q3 < worse.q1;
}

export function rankVerdicts(cells: Record<string, Spread | null>, rule: NoiseRule): Record<string, StrategyVerdict> {
	const known = Object.entries(cells).filter((entry): entry is [string, Spread] => entry[1] !== null && entry[1].n > 0);
	const verdicts: Record<string, StrategyVerdict> = {};
	for (const name of Object.keys(cells)) verdicts[name] = 'unknown';
	if (known.length === 0) return verdicts;
	const best = known.reduce((a, b) => (b[1].median < a[1].median ? b : a));
	for (const [name, cell] of known) {
		if (name === best[0]) continue;
		verdicts[name] = separated(best[1], cell, noiseFloor(best[1], rule)) ? 'loses' : 'inconclusive';
	}
	const rivals = known.filter(([name]) => name !== best[0]);
	verdicts[best[0]] =
		rivals.length > 0 && rivals.every(([name]) => verdicts[name] === 'loses') ? 'wins' : 'inconclusive';
	return verdicts;
}

export function relativeDifference(a: Spread, b: Spread): number {
	return Math.abs(a.median - b.median) / Math.max(Math.abs(a.median), Math.abs(b.median), Number.EPSILON);
}
