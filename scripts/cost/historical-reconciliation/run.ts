/**
 *   node --experimental-strip-types scripts/cost/historical-reconciliation/run.ts [<evidence.json>]
 *
 * Offline: without a file it reads the synthetic template. It prints ratios and shares, not amounts; a ratio to
 * this public model can be turned back into an amount, so what it prints for a real day stays private too.
 */
import { readFileSync } from 'node:fs';
import { parseEvidence } from './evidence.ts';
import { reconcile } from './reconcile.ts';

const file = process.argv[2] ?? new URL('./evidence-template.json', import.meta.url);
const result = reconcile(parseEvidence(readFileSync(file, 'utf8')));

const times = (value: number | null) => (value === null ? 'unknown' : `×${value.toFixed(value < 1.95 ? 2 : 1)}`);
const percent = (value: number | null) => (value === null ? 'unknown' : `${(value * 100).toFixed(0)} %`);
const runs = (value: number) => (Number.isFinite(value) ? value.toLocaleString('en-US') : 'any');
const row = (...cells: string[]) => console.log(`| ${cells.join(' | ')} |`);

console.log(
	result.origin === 'synthetic'
		? 'SYNTHETIC input: this checks the method and says nothing about production'
		: 'HISTORICAL input: observed over predicted; ×1 is agreement',
);

console.log('\nunits at the same number of function runs, observed over predicted');
row('day', 'revisions', 'held out', 'CPU', 'memory', 'origin', 'cost of a run', 'function storage', 'build', 'prices');
for (const day of result.days)
	row(
		day.label,
		day.oneRevision ? 'one' : 'several',
		day.heldOut ? 'yes' : 'no',
		times(day.traffic.activeCpuHours),
		times(day.traffic.memoryGbHours),
		times(day.traffic.originGb),
		times(day.runCost),
		times(day.functionStorage),
		times(day.build),
		times(day.priceList),
	);
if (result.excluded.length > 0) console.log(`not settled, left out: ${result.excluded.join(', ')}`);

console.log('\nmetered total without Deployment Storage, observed over predicted');
row('day', 'held out', 'at the mix rate', 'at the settled factor');
for (const { label, heldOut, total } of result.days)
	if (total) row(label, heldOut ? 'yes' : 'no', times(total.mixRate), times(total.settledFactor));

console.log('\ncost of a run by daily volume, against the mix rate');
row('function runs a day', 'days', 'low', 'median', 'high');
for (const { from, to, days, low, median, high } of result.bands)
	row(`${runs(from)} to ${runs(to)}`, String(days), times(low), times(median), times(high));

console.log('\nmonthly run cost with these factors instead of the constant settled factor: low / median / high');
row('month', 'share of the constant', 'change in € a day', 'runs without evidence');
for (const { month, shareOfConstantFactor: share, eurPerDayChange: change, uncoveredRunShare } of result.months)
	row(
		month,
		[share.low, share.median, share.high].map(percent).join(' / '),
		[change.low, change.median, change.high].map((eur) => eur.toFixed(3)).join(' / '),
		percent(uncoveredRunShare),
	);

console.log('\ndemand, observed over modeled (central)');
row('day', 'modeled day', 'function runs', 'edge requests', 'database awake');
for (const { label, day, ratios } of result.demand)
	row(label, day, times(ratios.functionRuns), times(ratios.edgeRequests), times(ratios.databaseAwakeHours));

console.log('\nshare of a 30-day allowance at the observed pace, against the normal month');
row('quota', 'observed', 'modeled low / central / high');
for (const { quota, observedShare, modeledShare } of result.quotas)
	row(
		quota,
		percent(observedShare),
		[modeledShare.low, modeledShare.central, modeledShare.high].map(percent).join(' / '),
	);

console.log(`\nmissing evidence\n  ${result.missing.join('\n  ')}`);
console.log(`\nfinancial verification: ${result.financialVerification} (#307)`);
