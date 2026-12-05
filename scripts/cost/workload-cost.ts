/**
 * Workload cost: what a measured walk of the built deployment would cost at a dated price list,
 * scaled by how often it happens.
 *
 *   cost = demand × resources per walk × unit price   (docs/foundation/cost-efficient-design.md)
 *
 * The resources come from `scripts/perf/serve-build-output.ts` (`/__build-output/stats` after a
 * walk with `scripts/perf/crawl-cost.ts`); the prices from `prices.json`, which names its sources,
 * its date and what it leaves out. Resource units are provider-independent; money is derived last.
 * This compares designs as demand grows. It is not a billing forecast: no allowance, credit, tier
 * or billing increment is applied, and local CPU is not the platform's CPU.
 *
 *   curl -s localhost:4173/__build-output/stats > walk.json
 *   bun run scripts/cost/workload-cost.ts walk.json --times 30
 */
import { readFileSync } from 'node:fs';

/** What one measured walk used, in provider-independent units. */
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
	return (Object.keys(resources) as (keyof WorkloadResources)[]).map((unit) => {
		const amount = resources[unit] * times;
		const price = prices.units[unit];
		return { unit, amount, cost: price ? (amount / price.per) * price.price : null };
	});
}

if (import.meta.main) {
	const [statsPath] = process.argv.slice(2).filter((arg) => !arg.startsWith('--'));
	const timesAt = process.argv.indexOf('--times');
	const times = timesAt === -1 ? 1 : Number(process.argv[timesAt + 1]);
	if (!statsPath || !(times > 0)) {
		console.error('usage: bun run scripts/cost/workload-cost.ts <stats.json> [--times N]');
		process.exit(2);
	}
	const prices = JSON.parse(readFileSync(new URL('./prices.json', import.meta.url), 'utf8')) as PriceList;
	const lines = workloadCost(resourcesOfWalk(JSON.parse(readFileSync(statsPath, 'utf8'))), prices, times);
	for (const line of lines) {
		const cost = line.cost === null ? 'no price' : `${line.cost.toFixed(4)} ${prices.currency}`;
		console.log(`${line.unit.padEnd(18)} ${line.amount.toPrecision(6).padStart(14)}  ${cost}`);
	}
	const total = lines.reduce((sum, line) => sum + (line.cost ?? 0), 0);
	console.log(`total, before allowances  ${total.toFixed(4)} ${prices.currency}  (prices checked ${prices.checked})`);
}
