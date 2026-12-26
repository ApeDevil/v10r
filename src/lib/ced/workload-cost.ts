/**
 * Workload cost: what a walk of the built deployment would cost at a dated price list, scaled by
 * how often it happens. The ONE calculation engine of Cost-Efficient Design: the command line
 * (`scripts/cost/workload-cost.ts`) prices a measured walk with it, the lab on `/cost-efficiency` prices an
 * illustrative one (`delivery-scenario.ts`) with it, in the browser. Pure: no file, network or
 * clock, so both run the same code.
 *
 *   cost = demand × resources per walk × unit price   (docs/foundation/cost-efficient-design.md)
 *
 * The resources come from `scripts/perf/serve-build-output.ts` (`/__build-output/stats` after a
 * walk with `scripts/perf/crawl-cost.ts`) or from a scenario; the prices from `prices.json` beside
 * this file, which names its sources, its date and what it leaves out. Resource units are
 * provider-independent; money is derived last. This compares designs as demand grows. It is not a
 * billing forecast: no allowance, credit, tier or billing increment is applied, and local CPU is
 * not the platform's CPU.
 */

/** What one walk used, in provider-independent units. */
export interface WorkloadResources {
	invocations: number;
	activeCpuHours: number;
	cdnRequests: number;
	dataTransferGb: number;
	originTransferGb: number;
}

export type PriceUnit = keyof WorkloadResources | 'provisionedMemoryGbHours';

export interface PriceList {
	checked: string;
	currency: string;
	units: Partial<Record<PriceUnit, { per: number; price: number }>>;
}

/** The counters `serve-build-output.ts` keeps. */
export interface BuildOutputStats {
	file: number;
	function: number;
	route: number;
	fileBytes: number;
	functionBytes: number;
	functionCpuMs: number;
}

/** The resource units in the order every report lists them. */
export const WORKLOAD_UNITS: readonly (keyof WorkloadResources)[] = [
	'invocations',
	'activeCpuHours',
	'cdnRequests',
	'dataTransferGb',
	'originTransferGb',
];

const GB = 1e9;

/** A walk's counters as resource units. Every request is a CDN request; a function's bytes cross from origin. */
export function resourcesOfWalk(stats: BuildOutputStats): WorkloadResources {
	const bytes = stats.fileBytes + stats.functionBytes;
	return {
		invocations: stats.function,
		activeCpuHours: stats.functionCpuMs / 3_600_000,
		cdnRequests: stats.file + stats.function + stats.route,
		dataTransferGb: bytes / GB,
		originTransferGb: stats.functionBytes / GB,
	};
}

export interface WorkloadCostLine {
	unit: keyof WorkloadResources;
	amount: number;
	cost: number | null;
}

/** Each resource times `times`, priced where the list has a price; null where it has none. */
export function workloadCost(resources: WorkloadResources, prices: PriceList, times = 1): WorkloadCostLine[] {
	return WORKLOAD_UNITS.map((unit) => {
		const amount = resources[unit] * times;
		const price = prices.units[unit];
		return { unit, amount, cost: price ? (amount / price.per) * price.price : null };
	});
}

/** The sum of the priced lines, before any allowance or credit; null when no line has a price. */
export function pricedTotal(lines: readonly WorkloadCostLine[]): number | null {
	const priced = lines.filter((line) => line.cost !== null);
	return priced.length === 0 ? null : priced.reduce((sum, line) => sum + (line.cost ?? 0), 0);
}
