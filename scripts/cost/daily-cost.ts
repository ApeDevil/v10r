/**
 * Daily cost model: what a synthetic day of v10r costs on the build that was just made.
 *
 *   NODE_ENV=production bun run build
 *   bun run cost:daily                                   # node --experimental-strip-types scripts/cost/daily-cost.ts
 *   bun run cost:daily -- --seed explorer-reading-rendered   # a seeded regression must fail
 *
 * Each request class of `daily-workload.ts` is routed through the build's own routing table
 * (`buildOutputSite` of the #285 crawl check, functions not run). Two results stay apart:
 *  - measured: which classes a function answers, the function runs and file bytes of each modeled
 *    day, and the bytes of the build's function bundles and static tree. Ceilings on function runs
 *    and function bundle bytes, and the classes declared as files, fail the check.
 *  - modeled: daily dollars from `daily-rates.json`, with low, central and high bounds, at today's
 *    retention and at the two-deployment floor. A modeled day that misses the target it declares
 *    fails; a declared miss is printed with its reason on every run.
 * Offline and deterministic: no provider, billing record or network is read.
 */
import { existsSync, lstatSync, readdirSync, realpathSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { type PriceList, workloadCost } from '#lib/ced/workload-cost.ts';
import { type AnsweredBy, buildOutputSite, CRAWL_SEEDS, type CrawlSeed, type CrawlSite } from './crawl-regression.ts';
import rates from './daily-rates.json' with { type: 'json' };
import {
	type CostTarget,
	MAX_FUNCTION_BUNDLE_BYTES,
	MODELED_DAYS,
	type ModeledDay,
	type ModeledDayName,
	REQUEST_CLASSES,
	type RequestClass,
} from './daily-workload.ts';

export type DailyRates = typeof rates;

export interface BuildStorage {
	functionBytes: number;
	staticBytes: number;
}

export interface ClassAnswer {
	name: string;
	address: string;
	expect: RequestClass['expect'];
	hops: AnsweredBy[];
	functionRuns: number;
	fileBytes: number;
}

export interface CostRange {
	low: number;
	central: number;
	high: number;
}

export interface DayResult {
	name: ModeledDayName;
	requests: number;
	functionRuns: number;
	maxFunctionRuns: number;
	fileGb: number;
	busiestFunctions: { name: string; runs: number }[];
	today: CostRange;
	floor: CostRange;
	parts: Record<'traffic' | 'functionStorage' | 'deploymentStorage' | 'build', number>;
	meets: CostTarget | null;
	missReason?: string;
}

export interface DailyCostReport {
	storage: BuildStorage;
	classes: ClassAnswer[];
	days: DayResult[];
	failures: string[];
}

const GB = 1e9;

function treeBytes(dir: string, seen: Set<string>): number {
	const real = realpathSync(dir);
	if (seen.has(real)) return 0;
	seen.add(real);
	let total = 0;
	for (const entry of readdirSync(real)) {
		const path = join(real, entry);
		const stat = lstatSync(path);
		if (stat.isSymbolicLink()) {
			const target = statSync(path);
			if (target.isDirectory()) total += treeBytes(path, seen);
			else if (!seen.has(realpathSync(path))) {
				seen.add(realpathSync(path));
				total += target.size;
			}
		} else if (stat.isDirectory()) total += treeBytes(path, seen);
		else total += stat.size;
	}
	return total;
}

export function measureBuildStorage(outputDir: string): BuildStorage {
	return {
		functionBytes: treeBytes(join(outputDir, 'functions'), new Set()),
		staticBytes: treeBytes(join(outputDir, 'static'), new Set()),
	};
}

export function functionBundleFailures(storage: BuildStorage, maxBytes = MAX_FUNCTION_BUNDLE_BYTES): string[] {
	if (storage.functionBytes <= maxBytes) return [];
	return [
		`function bundles: ${storage.functionBytes} bytes, ceiling ${maxBytes}. Every retained deployment holds them ` +
			'each day: find what the build newly traced (a native binary for another libc, an entry that names every ' +
			'grammar or locale) before raising MAX_FUNCTION_BUNDLE_BYTES in daily-workload.ts.',
	];
}

export async function answerClass(site: CrawlSite, requestClass: RequestClass, maxHops = 3): Promise<ClassAnswer> {
	const result: ClassAnswer = {
		name: requestClass.name,
		address: requestClass.address,
		expect: requestClass.expect,
		hops: [],
		functionRuns: 0,
		fileBytes: 0,
	};
	let address: string | null = requestClass.address;
	while (address && result.hops.length <= maxHops) {
		const answer = await site.answer(address, requestClass.client, false);
		result.hops.push(answer.answeredBy);
		if (answer.answeredBy === 'function') result.functionRuns++;
		if (answer.answeredBy === 'file') result.fileBytes += answer.bytes;
		address =
			answer.answeredBy === 'route' && answer.status >= 300 && answer.status < 400 && answer.location
				? new URL(answer.location, 'http://daily.local').pathname
				: null;
	}
	return result;
}

function trafficPriceList(rateList: DailyRates, withAllowanceSpent: boolean): PriceList {
	const { traffic } = rateList;
	return {
		checked: rateList.checked,
		currency: rateList.currency,
		units: {
			invocations: traffic.invocations,
			activeCpuHours: traffic.activeCpuHours,
			originTransferGb: traffic.originTransferGb,
			...(withAllowanceSpent ? { cdnRequests: traffic.cdnRequests, dataTransferGb: traffic.dataTransferGb } : {}),
		},
	};
}

function trafficCost(
	rateList: DailyRates,
	requests: number,
	functionRuns: number,
	fileGb: number,
	scale: number,
	withAllowanceSpent: boolean,
): number {
	const run = rateList.functionRun;
	const originTransferGb = (functionRuns * run.originKb * scale * 1000) / GB;
	const lines = workloadCost(
		{
			invocations: functionRuns,
			activeCpuHours: (functionRuns * run.activeCpuMs * scale) / 3_600_000,
			cdnRequests: requests,
			dataTransferGb: fileGb + originTransferGb,
			originTransferGb,
		},
		trafficPriceList(rateList, withAllowanceSpent),
	);
	const memory =
		((functionRuns * run.memoryGbSeconds * scale) / 3600) * rateList.traffic.provisionedMemoryGbHours.price;
	return lines.reduce((sum, line) => sum + (line.cost ?? 0), 0) + memory;
}

export function modelDay(
	day: ModeledDay,
	answers: readonly ClassAnswer[],
	storage: BuildStorage,
	rateList: DailyRates = rates,
): DayResult {
	let requests = 0;
	let functionRuns = 0;
	let fileBytes = 0;
	const runsByClass: { name: string; runs: number }[] = [];
	for (const [index, requestClass] of REQUEST_CLASSES.entries()) {
		const count = requestClass.perDay[day.name] ?? 0;
		const answer = answers[index];
		requests += count * answer.hops.length;
		functionRuns += count * answer.functionRuns;
		fileBytes += count * answer.fileBytes;
		if (answer.functionRuns > 0 && count > 0)
			runsByClass.push({ name: answer.name, runs: count * answer.functionRuns });
	}
	const fileGb = fileBytes / GB;
	const { storage: storageRates, build, functionRun } = rateList;
	const billedFunctionGb = (storage.functionBytes / GB) * storageRates.billedPerRawFunctionGb.ratio;
	const at = (retained: number) => {
		const held = retained + day.deploys;
		const functionStorage = held * billedFunctionGb * storageRates.functionStorageGbDay.price;
		const deployment = storageRates.deploymentStorageDayPerDeployment;
		const buildCost = day.deploys * build.minutesPerDeploy * build.pricePerMinute;
		const fixed = functionStorage + buildCost;
		return {
			functionStorage,
			deploymentStorage: (held * (deployment.low + deployment.high)) / 2,
			build: buildCost,
			range: {
				low:
					fixed + held * deployment.low + trafficCost(rateList, requests, functionRuns, fileGb, functionRun.low, false),
				central:
					fixed +
					(held * (deployment.low + deployment.high)) / 2 +
					trafficCost(rateList, requests, functionRuns, fileGb, 1, false),
				high:
					fixed +
					held * deployment.high +
					trafficCost(rateList, requests, functionRuns, fileGb, functionRun.high, true),
			},
		};
	};
	const today = at(storageRates.retainedDeployments.today);
	const floor = at(storageRates.retainedDeployments.floor);
	return {
		name: day.name,
		requests,
		functionRuns,
		maxFunctionRuns: day.maxFunctionRuns,
		fileGb,
		busiestFunctions: runsByClass.sort((a, b) => b.runs - a.runs).slice(0, 4),
		today: today.range,
		floor: floor.range,
		parts: {
			traffic: trafficCost(rateList, requests, functionRuns, fileGb, 1, false),
			functionStorage: today.functionStorage,
			deploymentStorage: today.deploymentStorage,
			build: today.build,
		},
		meets: day.meets,
		missReason: day.missReason,
	};
}

export function targetMet(cost: number, rateList: DailyRates = rates): CostTarget | null {
	if (cost <= rateList.targets.goal) return 'goal';
	if (cost <= rateList.targets.acceptance) return 'acceptance';
	return null;
}

const TARGET_RANK: Record<CostTarget, number> = { goal: 2, acceptance: 1 };

export async function checkDailyCost(
	site: CrawlSite,
	storage: BuildStorage,
	days: readonly ModeledDay[] = MODELED_DAYS,
	rateList: DailyRates = rates,
): Promise<DailyCostReport> {
	const failures: string[] = [];
	const classes: ClassAnswer[] = [];
	for (const requestClass of REQUEST_CLASSES) classes.push(await answerClass(site, requestClass));
	for (const answer of classes) {
		const chain = answer.hops.join(' → ');
		if (answer.expect === 'file' && answer.functionRuns > 0)
			failures.push(
				`${answer.name} ${answer.address}: declared a file, now runs ${answer.functionRuns} function(s) [${chain}]. ` +
					'Every modeled day that carries it pays one run per request: answer it from the file again.',
			);
		if (answer.expect === 'function' && answer.functionRuns === 0)
			failures.push(
				`${answer.name} ${answer.address}: declared a function, now answered without one [${chain}]. ` +
					'Bank the saving: set expect to file in daily-workload.ts and lower maxFunctionRuns of the days that carry it.',
			);
	}
	const results = days.map((day) => modelDay(day, classes, storage, rateList));
	for (const day of results) {
		if (day.functionRuns > day.maxFunctionRuns)
			failures.push(
				`${day.name}: ${day.functionRuns} function runs a day, ceiling ${day.maxFunctionRuns}. Busiest: ${day.busiestFunctions
					.map(({ name, runs }) => `${name} ${runs}`)
					.join(', ')}`,
			);
		const met = targetMet(day.today.central, rateList);
		if (day.meets && (!met || TARGET_RANK[met] < TARGET_RANK[day.meets]))
			failures.push(
				`${day.name}: modeled ${usd(day.today.central)} a day misses the ${day.meets} target ` +
					`(${usd(rateList.targets[day.meets])}) it declares: a class above moved to a function or its ceiling grew.`,
			);
	}
	return { storage, classes, days: results, failures };
}

const usd = (value: number) => `$${value.toFixed(4)}`;
const share = (value: number, rateList: DailyRates) => `${(value / rateList.targets.acceptance).toFixed(2)} T`;

export function formatDailyCostReport(report: DailyCostReport, rateList: DailyRates = rates): string {
	const { storage } = report;
	const lines = [
		`build: function bundles ${(storage.functionBytes / GB).toFixed(3)} GB, static tree ${(storage.staticBytes / GB).toFixed(3)} GB ` +
			`(billed function storage per retained deployment ≈ ${((storage.functionBytes / GB) * rateList.storage.billedPerRawFunctionGb.ratio).toFixed(3)} GB)`,
		'classes answered by a function: ' +
			report.classes
				.filter((answer) => answer.functionRuns > 0)
				.map((answer) => answer.name)
				.join(', '),
		'',
		'measured on this build (synthetic workload)',
		`${'day'.padEnd(13)} ${'requests'.padStart(9)} ${'function runs'.padStart(14)} ${'ceiling'.padStart(8)} ${'file GB, uncompressed'.padStart(22)}`,
		...report.days.map(
			(day) =>
				`${day.name.padEnd(13)} ${String(day.requests).padStart(9)} ${String(day.functionRuns).padStart(14)} ` +
				`${String(day.maxFunctionRuns).padStart(8)} ${day.fileGb.toFixed(2).padStart(22)}`,
		),
		'',
		`modeled daily cost, ${rateList.region} rates checked ${rateList.checked}; T = ${usd(rateList.targets.acceptance)} acceptance, G = ${usd(rateList.targets.goal)} goal`,
		`${'day'.padEnd(13)} ${`${rateList.storage.retainedDeployments.today} retained: low – central – high`.padEnd(44)} ${'share'.padStart(7)}  ${`${rateList.storage.retainedDeployments.floor} retained, central`.padEnd(20)} verdict`,
	];
	for (const day of report.days) {
		const met = targetMet(day.today.central, rateList);
		const verdict = met
			? `meets ${met === 'goal' ? 'G' : 'T'}`
			: `TARGET MISS${day.meets ? '' : ` (declared: ${day.missReason})`}`;
		lines.push(
			`${day.name.padEnd(13)} ${`${usd(day.today.low)} – ${usd(day.today.central)} – ${usd(day.today.high)}`.padEnd(44)} ` +
				`${share(day.today.central, rateList).padStart(7)}  ${`${usd(day.floor.central)} (${share(day.floor.central, rateList)})`.padEnd(20)} ${verdict}`,
		);
	}
	lines.push(
		'',
		`central parts at ${rateList.storage.retainedDeployments.today} retained`,
		`${'day'.padEnd(13)} ${'traffic'.padStart(9)} ${'function storage'.padStart(17)} ${'deployment storage'.padStart(19)} ${'build'.padStart(9)}`,
		...report.days.map(
			(day) =>
				`${day.name.padEnd(13)} ${usd(day.parts.traffic).padStart(9)} ${usd(day.parts.functionStorage).padStart(17)} ` +
				`${usd(day.parts.deploymentStorage).padStart(19)} ${usd(day.parts.build).padStart(9)}`,
		),
	);
	if (process.argv.includes('--assumptions'))
		lines.push('', 'unknowns:', ...rateList.unknowns.map((unknown) => `  - ${unknown}`));
	if (report.failures.length > 0)
		lines.push('', `FAILED (${report.failures.length}):`, ...report.failures.map((failure) => `  - ${failure}`));
	else lines.push('', 'passed');
	return lines.join('\n');
}

if (process.argv[1]?.endsWith('daily-cost.ts')) {
	const at = process.argv.indexOf('--seed');
	const seed = at === -1 ? undefined : (process.argv[at + 1] as CrawlSeed);
	if (seed && !(seed in CRAWL_SEEDS)) {
		console.error(`unknown seed ${seed}; one of: ${Object.keys(CRAWL_SEEDS).join(', ')}`);
		process.exit(2);
	}
	const outputDir = resolve('.vercel/output');
	if (!existsSync(join(outputDir, 'config.json'))) {
		console.error('daily-cost: no build output; run `NODE_ENV=production bun run build` first');
		process.exit(2);
	}
	if (seed) console.log(`seeded regression: ${seed}: ${CRAWL_SEEDS[seed]}`);
	const storage = measureBuildStorage(outputDir);
	const report = await checkDailyCost(buildOutputSite(outputDir, seed), storage);
	report.failures.push(...functionBundleFailures(storage));
	if (process.argv.includes('--json')) console.log(JSON.stringify(report, null, 1));
	console.log(formatDailyCostReport(report));
	process.exit(report.failures.length > 0 ? 1 : 0);
}
