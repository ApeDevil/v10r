/**
 * Workload cost on the command line: prices a measured walk of the built deployment with the
 * shared engine (`#lib/ced/workload-cost.ts`) and the dated price list beside it
 * (`src/lib/ced/prices.json`), the same code the lab on `/cost-efficiency` runs in the browser.
 *
 *   curl -s localhost:4173/__build-output/stats > walk.json
 *   bun run scripts/cost/workload-cost.ts walk.json --times 30
 *
 * It compares designs as demand grows; it is not a billing forecast (no allowance, credit, tier or
 * billing increment is applied, and local CPU is not the platform's CPU).
 */
import { readFileSync } from 'node:fs';
import prices from '#lib/ced/prices.json' with { type: 'json' };
import { type PriceList, pricedTotal, resourcesOfWalk, workloadCost } from '#lib/ced/workload-cost.ts';

if (import.meta.main) {
	const [statsPath] = process.argv.slice(2).filter((arg) => !arg.startsWith('--'));
	const timesAt = process.argv.indexOf('--times');
	const times = timesAt === -1 ? 1 : Number(process.argv[timesAt + 1]);
	if (!statsPath || !(times > 0)) {
		console.error('usage: bun run scripts/cost/workload-cost.ts <stats.json> [--times N]');
		process.exit(2);
	}
	const list = prices as PriceList;
	const lines = workloadCost(resourcesOfWalk(JSON.parse(readFileSync(statsPath, 'utf8'))), list, times);
	for (const line of lines) {
		const cost = line.cost === null ? 'no price' : `${line.cost.toFixed(4)} ${list.currency}`;
		console.log(`${line.unit.padEnd(18)} ${line.amount.toPrecision(6).padStart(14)}  ${cost}`);
	}
	const total = pricedTotal(lines) ?? 0;
	console.log(`total, before allowances  ${total.toFixed(4)} ${list.currency}  (prices checked ${list.checked})`);
}
