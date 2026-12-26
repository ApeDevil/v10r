export const BENCHMARK_KINDS = ['count', 'timing', 'hardware', 'energy', 'ai trial', 'cost estimate'] as const;
export type BenchmarkKind = (typeof BENCHMARK_KINDS)[number];

export interface CountBaseline {
	value: number;
	unit: string;
	better: 'less' | 'more';
	/** The value before the improvement, counted the same way on an older revision. */
	before?: number;
}

export interface Benchmark {
	/** Never renamed and never given to another workload: two runs compare by it. */
	id: string;
	goals: number[];
	kind: BenchmarkKind;
	workload: string;
	/** Present when `bench:compare` counts it; any other row states its last result in words. */
	count?: CountBaseline;
	result?: string;
	/** Where the baseline was measured. */
	revision: string;
	command: string;
	needs: string;
	source: string;
	/** The check inside `validate` or `validate:build` that stops a regression. Counts only. */
	gate?: string;
}

export type CountOutcome = 'equal' | 'better' | 'worse';

export function compareCount({ value: baseline, better }: CountBaseline, value: number): CountOutcome {
	if (!Number.isFinite(value)) throw new Error('a count that was not measured cannot be compared');
	if (value === baseline) return 'equal';
	return value < baseline === (better === 'less') ? 'better' : 'worse';
}

export function indexProblems(
	benchmarks: readonly Benchmark[],
	counted: readonly string[],
	exists: (path: string) => boolean,
): string[] {
	const problems: string[] = [];
	const seen = new Set<string>();
	for (const { id, kind, count, result, gate, source } of benchmarks) {
		if (seen.has(id)) problems.push(`${id}: listed twice`);
		seen.add(id);
		if (count && kind !== 'count') problems.push(`${id}: a ${kind} is compared as a count`);
		if (gate && kind !== 'count') problems.push(`${id}: a ${kind} is a gate`);
		if (Boolean(count) === Boolean(result)) problems.push(`${id}: needs either a count or a result in words`);
		if (Boolean(count) !== counted.includes(id)) problems.push(`${id}: ${count ? 'nothing counts it' : 'no baseline'}`);
		for (const path of [source, gate]) if (path && !exists(path)) problems.push(`${id}: ${path} is gone`);
	}
	for (const id of counted) if (!seen.has(id)) problems.push(`${id}: counted but not listed`);
	return problems;
}
