/**
 *   NODE_ENV=production bun run build
 *   node --experimental-strip-types scripts/cost/monthly-demand/run.ts [--json <file>]
 *
 * Offline: routes the workload of `cost:daily` through the build's own table and reads no provider,
 * bill or network. Every figure is modeled.
 */
import { existsSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { buildOutputSite } from '../crawl-regression.ts';
import { type BuildStorage, checkDailyCost, measureBuildStorage } from '../daily-cost.ts';
import dailyRates from '../daily-rates.json' with { type: 'json' };
import assumptions from './assumptions.json' with { type: 'json' };
import {
	affordableRunsPerDay,
	assumptionSwings,
	assumptionValues,
	type MonthResult,
	meteredMonth,
	modelMonth,
	type QuotaUse,
} from './month-cost.ts';
import { MONTH_FIXTURES } from './month-fixtures.ts';

const outputDir = resolve('.vercel/output');
if (!existsSync(join(outputDir, 'config.json'))) {
	console.error('monthly-demand: no build output; run `NODE_ENV=production bun run build` first');
	process.exit(2);
}
const storage = measureBuildStorage(outputDir);
const { classes, failures } = await checkDailyCost(buildOutputSite(outputDir), storage);
if (failures.length > 0) {
	console.error(`monthly-demand: the workload no longer matches this build:\n  ${failures.join('\n  ')}`);
	process.exit(1);
}

const central = assumptionValues('central');
const at = (values: typeof central) => MONTH_FIXTURES.map((month) => modelMonth(month, classes, storage, values));
const months = { low: at(assumptionValues('low')), central: at(central), high: at(assumptionValues('high')) };
const rendered = at({ ...central, crawlerFunctionShare: assumptions.crawlerFunctionShareIfRendered });
const swings = MONTH_FIXTURES.map((month) => ({
	month: month.name,
	swings: assumptionSwings(month, classes, storage),
}));

const { platformFloor, manualFloor, today } = dailyRates.storage.retainedDeployments;
const SETTLED_FACTOR = dailyRates.functionRun.settled.factor;
const withoutFunctions: BuildStorage = { ...storage, functionBytes: 0 };
const habits = [
	{ label: `${today} kept, 11.2 releases a week`, held: storage, retained: today, releasesPerWeek: 11.2 },
	{ label: `${platformFloor} kept, 2 releases a week`, held: storage, retained: platformFloor, releasesPerWeek: 2 },
	{ label: `${platformFloor} kept, 1 release a week`, held: storage, retained: platformFloor, releasesPerWeek: 1 },
	{ label: `${platformFloor} kept, no release`, held: storage, retained: platformFloor, releasesPerWeek: 0 },
	{ label: `${manualFloor} kept, 1 release a week`, held: storage, retained: manualFloor, releasesPerWeek: 1 },
	{ label: `${manualFloor} kept, no release`, held: storage, retained: manualFloor, releasesPerWeek: 0 },
	{
		label: `files only, ${platformFloor} kept, no release`,
		held: withoutFunctions,
		retained: platformFloor,
		releasesPerWeek: 0,
	},
];
const STORAGE_BOUNDS = [0, 0.5, 1];
const conditions = habits.map(({ label, held, ...habit }) => ({
	label,
	standingEurPerDay: STORAGE_BOUNDS.map(
		(deploymentStorageBound) =>
			meteredMonth(0, held, habit, { ...central, deploymentStorageBound }).usd /
			central.usdPerEur /
			assumptions.daysPerMonth,
	),
	runsPerDay: STORAGE_BOUNDS.flatMap((deploymentStorageBound) =>
		[1, SETTLED_FACTOR].map((runFactor) =>
			affordableRunsPerDay(held, habit, { ...central, deploymentStorageBound, runFactor }),
		),
	),
}));

const count = (value: number) => Math.round(value).toLocaleString('en-US');
const eur = (value: number) => `€${value.toFixed(4)}`;
const usd = (value: number) => `$${value.toFixed(2)}`;
const quota = ({ share, lastsDays }: QuotaUse) =>
	`${(share * 100).toFixed(0)} %${lastsDays === null ? '' : ` (spent on day ${Math.ceil(lastsDays)})`}`;
const row = (...cells: string[]) => console.log(`| ${cells.join(' | ')} |`);
const spread = (index: number, pick: (month: MonthResult) => string) =>
	`${pick(months.low[index])} / **${pick(months.central[index])}** / ${pick(months.high[index])}`;

console.log(`assumptions ${assumptions.version}, prices ${dailyRates.checked}; low / central / high, all modeled`);
const fixed = Object.entries(assumptions.fixedUsdPerMonth).map(([name, price]) => `${name} $${price}`);
console.log(`fixed a month: ${fixed.join(', ')}`);

console.log('\ndemand a month');
row('month', 'requests', 'function runs', 'transfer GB', 'database awake h', 'Redis calls');
for (const [index, month] of MONTH_FIXTURES.entries())
	row(
		month.name,
		spread(index, ({ demand }) => count(demand.requests)),
		spread(index, ({ demand }) => count(demand.functionRuns)),
		spread(index, ({ demand }) => count(demand.transferGb)),
		spread(index, ({ demand }) => count(demand.awakeHours)),
		spread(index, ({ demand }) => count(demand.redisCalls)),
	);

console.log('\nmarginal Vercel usage, before the credit');
row('month', 'a month', 'a day', 'share of the credit', 'central parts a month');
for (const [index, month] of MONTH_FIXTURES.entries())
	row(
		month.name,
		spread(index, ({ metered }) => usd(metered.usd)),
		spread(index, ({ eurPerDay }) => eur(eurPerDay)),
		spread(index, ({ creditShare }) => `${(creditShare * 100).toFixed(0)} %`),
		Object.entries(months.central[index].metered.parts)
			.map(([part, value]) => `${part} ${usd(value)}`)
			.join(', '),
	);

console.log('\nquotas');
row('month', 'Neon compute', 'Upstash commands', 'CDN requests', 'CDN transfer', 'CDN if billed on demand');
for (const [index, month] of MONTH_FIXTURES.entries())
	row(
		month.name,
		spread(index, ({ neon }) => quota(neon)),
		spread(index, ({ upstash }) => quota(upstash)),
		spread(index, ({ cdnRequests }) => quota(cdnRequests)),
		spread(index, ({ cdnTransfer }) => quota(cdnTransfer)),
		spread(index, ({ cdnOnDemandUsd }) => usd(cdnOnDemandUsd)),
	);

console.log('\nif every crawler page were rendered instead of read from a file (central)');
row('month', 'function runs', 'a month', 'a day', 'Neon compute');
for (const { name, demand, metered, eurPerDay, neon } of rendered)
	row(name, count(demand.functionRuns), usd(metered.usd), eur(eurPerDay), quota(neon));

for (const { month, swings: ranked } of swings) {
	console.log(`\nsensitivity, ${month}: one assumption at a time`);
	row('assumption', 'range', 'a day', 'Neon compute', 'CDN requests');
	for (const { name, low, high } of ranked) {
		const range = assumptions.ranges[name];
		row(
			name,
			`${range.low} to ${range.high}`,
			`${eur(low.eurPerDay)} to ${eur(high.eurPerDay)}`,
			`${quota(low.neon)} to ${quota(high.neon)}`,
			`${quota(low.cdnRequests)} to ${quota(high.cdnRequests)}`,
		);
	}
}

console.log(`\nconditions for €${assumptions.dailyAmbitionEur} a day: function runs a day that still fit`);
row(
	'deployments',
	'standing cost a day by deployment storage none / middle / high',
	...['none', 'middle', 'high'].flatMap((bound) => [`${bound}, ×1`, `${bound}, ×${SETTLED_FACTOR}`]),
);
for (const { label, standingEurPerDay, runsPerDay } of conditions)
	row(
		label,
		standingEurPerDay.map(eur).join(' / '),
		...runsPerDay.map((runs) => (runs === null ? 'none' : count(runs))),
	);

const jsonAt = process.argv.indexOf('--json');
if (jsonAt !== -1)
	writeFileSync(
		process.argv[jsonAt + 1],
		`${JSON.stringify({ assumptions: assumptions.version, storage, months, rendered, swings, conditions }, null, '\t')}\n`,
	);
