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
 *    retention, at the platform's retention floor and at the per-run factor read from a settled day.
 *    Each day is judged against T (acceptance) and C (ambition) apart. A modeled day that misses the
 *    target it declares fails; a declared miss is printed with its reason on every run. Rolling
 *    7-day averages per release cadence and the limit of each lever follow. A seeded run also
 *    prints what the seed adds to each day against the same build without it.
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
	RELEASE_CADENCES,
	REQUEST_CLASSES,
	type ReleaseCadence,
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
	settled: CostRange;
	parts: Record<CostPart, number>;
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

export interface DayTraffic {
	requests: number;
	functionRuns: number;
	fileGb: number;
}

export interface CostScenario {
	retained: number;
	deploys: number;
	runFactor?: number;
	billedGbPerDeployment?: number;
}

export type CostPart = 'compute' | 'transfer' | 'functionStorage' | 'deploymentStorage' | 'build';

export const COST_PARTS: readonly CostPart[] = ['compute', 'transfer', 'functionStorage', 'deploymentStorage', 'build'];

export interface DayCost {
	range: CostRange;
	parts: Record<CostPart, number>;
}

function trafficParts(
	rateList: DailyRates,
	traffic: DayTraffic,
	scale: number,
	runFactor: number,
	withAllowanceSpent: boolean,
): { compute: number; transfer: number } {
	const run = rateList.functionRun;
	const { functionRuns } = traffic;
	const originTransferGb = (functionRuns * run.originKb * scale * 1000) / GB;
	const lines = workloadCost(
		{
			invocations: functionRuns,
			activeCpuHours: (functionRuns * run.activeCpuMs * scale) / 3_600_000,
			cdnRequests: traffic.requests,
			dataTransferGb: traffic.fileGb + originTransferGb,
			originTransferGb,
		},
		trafficPriceList(rateList, withAllowanceSpent),
	);
	const costOf = (units: string[]) =>
		lines.filter((line) => units.includes(line.unit)).reduce((sum, line) => sum + (line.cost ?? 0), 0);
	const memory =
		((functionRuns * run.memoryGbSeconds * scale) / 3600) * rateList.traffic.provisionedMemoryGbHours.price;
	return {
		compute: (costOf(['invocations', 'activeCpuHours']) + memory) * runFactor,
		transfer: costOf(['originTransferGb']) * runFactor + costOf(['cdnRequests', 'dataTransferGb']),
	};
}

export function billedGbPerDeployment(storage: BuildStorage, rateList: DailyRates = rates): number {
	return (storage.functionBytes / GB) * rateList.storage.billedPerRawFunctionGb.ratio;
}

export function dayCost(
	traffic: DayTraffic,
	storage: BuildStorage,
	scenario: CostScenario,
	rateList: DailyRates = rates,
): DayCost {
	const { storage: storageRates, build, functionRun } = rateList;
	const runFactor = scenario.runFactor ?? 1;
	const billedGb = scenario.billedGbPerDeployment ?? billedGbPerDeployment(storage, rateList);
	const held = scenario.retained + scenario.deploys;
	const deployment = storageRates.deploymentStorageDayPerDeployment;
	const functionStorage = held * billedGb * storageRates.functionStorageGbDay.price;
	const buildCost = scenario.deploys * build.minutesPerDeploy * build.pricePerMinute;
	const fixed = functionStorage + buildCost;
	const sum = (parts: { compute: number; transfer: number }) => parts.compute + parts.transfer;
	const central = trafficParts(rateList, traffic, 1, runFactor, false);
	const deploymentStorage = (held * (deployment.low + deployment.high)) / 2;
	return {
		range: {
			low: fixed + held * deployment.low + sum(trafficParts(rateList, traffic, functionRun.low, runFactor, false)),
			central: fixed + deploymentStorage + sum(central),
			high: fixed + held * deployment.high + sum(trafficParts(rateList, traffic, functionRun.high, runFactor, true)),
		},
		parts: { ...central, functionStorage, deploymentStorage, build: buildCost },
	};
}

export function dayTraffic(
	day: ModeledDayName,
	answers: readonly ClassAnswer[],
): DayTraffic & {
	busiestFunctions: { name: string; runs: number }[];
} {
	let requests = 0;
	let functionRuns = 0;
	let fileBytes = 0;
	const runsByClass: { name: string; runs: number }[] = [];
	for (const [index, requestClass] of REQUEST_CLASSES.entries()) {
		const count = requestClass.perDay[day] ?? 0;
		const answer = answers[index];
		requests += count * answer.hops.length;
		functionRuns += count * answer.functionRuns;
		fileBytes += count * answer.fileBytes;
		if (answer.functionRuns > 0 && count > 0)
			runsByClass.push({ name: answer.name, runs: count * answer.functionRuns });
	}
	return {
		requests,
		functionRuns,
		fileGb: fileBytes / GB,
		busiestFunctions: runsByClass.sort((a, b) => b.runs - a.runs).slice(0, 4),
	};
}

export function modelDay(
	day: ModeledDay,
	answers: readonly ClassAnswer[],
	storage: BuildStorage,
	rateList: DailyRates = rates,
): DayResult {
	const { busiestFunctions, ...traffic } = dayTraffic(day.name, answers);
	const retained = rateList.storage.retainedDeployments;
	const today = dayCost(traffic, storage, { retained: retained.today, deploys: day.deploys }, rateList);
	const floor = dayCost(traffic, storage, { retained: retained.platformFloor, deploys: day.deploys }, rateList);
	const settled = dayCost(
		traffic,
		storage,
		{ retained: retained.today, deploys: day.deploys, runFactor: rateList.functionRun.settled.factor },
		rateList,
	);
	return {
		name: day.name,
		...traffic,
		maxFunctionRuns: day.maxFunctionRuns,
		busiestFunctions,
		today: today.range,
		floor: floor.range,
		settled: settled.range,
		parts: today.parts,
		meets: day.meets,
		missReason: day.missReason,
	};
}

export function targetMet(cost: number, rateList: DailyRates = rates): CostTarget | null {
	if (cost <= rateList.targets.ambition) return 'ambition';
	if (cost <= rateList.targets.acceptance) return 'acceptance';
	return null;
}

export function dominantPart(parts: Record<CostPart, number>): { part: CostPart; share: number } {
	const total = COST_PARTS.reduce((sum, part) => sum + parts[part], 0);
	const part = COST_PARTS.reduce((best, candidate) => (parts[candidate] > parts[best] ? candidate : best));
	return { part, share: total > 0 ? parts[part] / total : 0 };
}

export function retainedAtCadence(perWeek: number, rateList: DailyRates = rates): number {
	const retained = rateList.storage.retainedDeployments;
	return Math.max(retained.platformFloor, Math.round((retained.retentionDays * perWeek) / 7));
}

export interface RollingAverage {
	cadence: ReleaseCadence;
	day: ModeledDayName;
	retained: number;
	model: CostRange;
	settled: number;
}

export function rollingAverages(
	answers: readonly ClassAnswer[],
	storage: BuildStorage,
	rateList: DailyRates = rates,
	cadences: readonly ReleaseCadence[] = RELEASE_CADENCES,
	days: readonly ModeledDayName[] = ['idle', 'ordinary', 'crawler-wave'],
	retainedOverride?: number,
): RollingAverage[] {
	const averages: RollingAverage[] = [];
	for (const cadence of cadences)
		for (const day of days) {
			const { busiestFunctions: _, ...traffic } = dayTraffic(day, answers);
			const scenario = {
				retained: retainedOverride ?? retainedAtCadence(cadence.perWeek, rateList),
				deploys: cadence.perWeek / 7,
			};
			averages.push({
				cadence,
				day,
				retained: scenario.retained,
				model: dayCost(traffic, storage, scenario, rateList).range,
				settled: dayCost(traffic, storage, { ...scenario, runFactor: rateList.functionRun.settled.factor }, rateList)
					.range.central,
			});
		}
	return averages;
}

export type SensitivityLever = 'functionRuns' | 'retained' | 'billedGbPerDeployment' | 'releasesPerWeek';

export interface LeverLimit {
	lever: SensitivityLever;
	now: number;
	ambition: number | null;
	acceptance: number | null;
}

export interface Sensitivity {
	day: ModeledDayName;
	cadence: ReleaseCadence;
	runFactor: number;
	leverLimits: LeverLimit[];
}

export function sensitivity(
	day: ModeledDayName,
	cadence: ReleaseCadence,
	runFactor: number,
	answers: readonly ClassAnswer[],
	storage: BuildStorage,
	rateList: DailyRates = rates,
): Sensitivity {
	const { busiestFunctions: _, ...traffic } = dayTraffic(day, answers);
	const base: Required<CostScenario> = {
		retained: retainedAtCadence(cadence.perWeek, rateList),
		deploys: cadence.perWeek / 7,
		runFactor,
		billedGbPerDeployment: billedGbPerDeployment(storage, rateList),
	};
	const costWith = (lever: SensitivityLever, value: number) => {
		if (lever === 'functionRuns')
			return dayCost(
				{ ...traffic, functionRuns: value, requests: traffic.requests - traffic.functionRuns + value },
				storage,
				base,
				rateList,
			).range.central;
		if (lever === 'releasesPerWeek')
			return dayCost(traffic, storage, { ...base, deploys: value / 7 }, rateList).range.central;
		return dayCost(traffic, storage, { ...base, [lever]: value }, rateList).range.central;
	};
	const now: Record<SensitivityLever, number> = {
		functionRuns: traffic.functionRuns,
		retained: base.retained,
		billedGbPerDeployment: base.billedGbPerDeployment,
		releasesPerWeek: cadence.perWeek,
	};
	const solve = (lever: SensitivityLever, target: number) => {
		const atZero = costWith(lever, 0);
		const slope = costWith(lever, 1) - atZero;
		if (atZero > target) return null;
		return slope > 0 ? (target - atZero) / slope : Number.POSITIVE_INFINITY;
	};
	return {
		day,
		cadence,
		runFactor,
		leverLimits: (Object.keys(now) as SensitivityLever[]).map((lever) => ({
			lever,
			now: now[lever],
			ambition: solve(lever, rateList.targets.ambition),
			acceptance: solve(lever, rateList.targets.acceptance),
		})),
	};
}

export interface RegressionDelta {
	day: ModeledDayName;
	functionRuns: number;
	central: number;
	settled: number;
}

export function regressionDeltas(baseline: DailyCostReport, seeded: DailyCostReport): RegressionDelta[] {
	return seeded.days.map((day) => {
		const before = baseline.days.find((candidate) => candidate.name === day.name);
		return {
			day: day.name,
			functionRuns: day.functionRuns - (before?.functionRuns ?? 0),
			central: day.today.central - (before?.today.central ?? 0),
			settled: day.settled.central - (before?.settled.central ?? 0),
		};
	});
}

export function changedClasses(baseline: DailyCostReport, seeded: DailyCostReport): string[] {
	return seeded.classes.flatMap((answer, index) => {
		const before = baseline.classes[index];
		if (!before || answer.functionRuns === before.functionRuns) return [];
		return [`${answer.name} ${answer.address}: ${before.hops.join(' → ')} became ${answer.hops.join(' → ')}`];
	});
}

const TARGET_RANK: Record<CostTarget, number> = { ambition: 2, acceptance: 1 };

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
const inC = (value: number, rateList: DailyRates) => `${(value / rateList.targets.ambition).toFixed(2)} C`;
const inT = (value: number, rateList: DailyRates) => `${(value / rateList.targets.acceptance).toFixed(2)} T`;
function formatLeverLimit(lever: SensitivityLever, value: number | null): string {
	if (value === null) return 'unreachable';
	if (!Number.isFinite(value)) return 'any';
	if (value < 0) return 'unreachable';
	return lever === 'billedGbPerDeployment' || lever === 'releasesPerWeek'
		? value.toFixed(2)
		: String(Math.floor(value));
}

export function formatDailyCostReport(
	report: DailyCostReport,
	rateList: DailyRates = rates,
	answers: readonly ClassAnswer[] = report.classes,
): string {
	const { storage } = report;
	const retained = rateList.storage.retainedDeployments;
	const settledFactor = rateList.functionRun.settled.factor;
	const twoWindows = RELEASE_CADENCES.find((cadence) => cadence.perWeek === 2) ?? RELEASE_CADENCES[0];
	const lines = [
		`build: function bundles ${(storage.functionBytes / GB).toFixed(3)} GB, static tree ${(storage.staticBytes / GB).toFixed(3)} GB ` +
			`(billed function storage per retained deployment ≈ ${billedGbPerDeployment(storage, rateList).toFixed(3)} GB)`,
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
		`modeled daily cost, ${rateList.region} rates checked ${rateList.checked}; ` +
			`T = ${usd(rateList.targets.acceptance)} acceptance, C = ${usd(rateList.targets.ambition)} ambition, tracked apart`,
		`${'day'.padEnd(13)} ${`${retained.today} retained: low – central – high`.padEnd(44)} ${'share'.padStart(7)} ` +
			`${`${retained.platformFloor} retained`.padStart(12)} ${`settled ×${settledFactor}`.padStart(13)}  T verdict${''.padEnd(30)} C verdict`,
	];
	for (const day of report.days) {
		const met = targetMet(day.today.central, rateList);
		const tVerdict = met !== null ? 'meets T' : `TARGET MISS${day.meets ? '' : ` (declared: ${day.missReason})`}`;
		const { part, share } = dominantPart(day.parts);
		const cVerdict =
			met === 'ambition'
				? 'meets C'
				: `misses C, ${inC(day.today.central, rateList)}; largest part ${part} ${(share * 100).toFixed(0)} %`;
		lines.push(
			`${day.name.padEnd(13)} ${`${usd(day.today.low)} – ${usd(day.today.central)} – ${usd(day.today.high)}`.padEnd(44)} ` +
				`${inT(day.today.central, rateList).padStart(7)} ${inT(day.floor.central, rateList).padStart(12)} ` +
				`${inT(day.settled.central, rateList).padStart(13)}  ${tVerdict.padEnd(39)} ${cVerdict}`,
		);
	}
	lines.push(
		'',
		`central parts at ${retained.today} retained`,
		`${'day'.padEnd(13)} ${'compute'.padStart(9)} ${'transfer'.padStart(9)} ${'function storage'.padStart(17)} ${'deployment storage'.padStart(19)} ${'build'.padStart(9)}`,
		...report.days.map(
			(day) =>
				`${day.name.padEnd(13)} ${usd(day.parts.compute).padStart(9)} ${usd(day.parts.transfer).padStart(9)} ` +
				`${usd(day.parts.functionStorage).padStart(17)} ${usd(day.parts.deploymentStorage).padStart(19)} ${usd(day.parts.build).padStart(9)}`,
		),
		'',
		'7-day rolling average by release cadence (retained = 30 days of releases, at least the platform floor)',
		`${'cadence'.padEnd(12)} ${'per week'.padStart(8)} ${'retained'.padStart(9)} ${'day'.padEnd(13)} ${'model central (low – high)'.padEnd(30)} ${'model'.padStart(8)} ${`settled ×${settledFactor}`.padStart(13)}`,
		...[
			...rollingAverages(answers, storage, rateList),
			...rollingAverages(answers, storage, rateList, [twoWindows], undefined, retained.manualFloor),
		].map(
			(average) =>
				`${average.cadence.name.padEnd(12)} ${String(average.cadence.perWeek).padStart(8)} ${String(average.retained).padStart(9)} ` +
				`${average.day.padEnd(13)} ${`${inC(average.model.central, rateList)} (${inC(average.model.low, rateList)} – ${inC(average.model.high, rateList)})`.padEnd(30)} ` +
				`${inT(average.model.central, rateList).padStart(8)} ${inC(average.settled, rateList).padStart(13)}`,
		),
		`(${retained.manualFloor} retained needs deleting deployments by hand: an owner decision, not a setting this check assumes)`,
		'',
		'sensitivity: the most each lever may reach with the others held, for C and for T (two windows a week)',
	);
	for (const day of ['idle', 'ordinary'] as const)
		for (const runFactor of [1, settledFactor]) {
			const result = sensitivity(day, twoWindows, runFactor, answers, storage, rateList);
			lines.push(
				`  ${day}, per-run cost ×${runFactor}: ` +
					result.leverLimits
						.map(
							(leverLimit) =>
								`${leverLimit.lever} now ${formatLeverLimit(leverLimit.lever, leverLimit.now)}, ` +
								`C ≤ ${formatLeverLimit(leverLimit.lever, leverLimit.ambition)}, T ≤ ${formatLeverLimit(leverLimit.lever, leverLimit.acceptance)}`,
						)
						.join('; '),
			);
		}
	if (process.argv.includes('--assumptions'))
		lines.push('', 'unknowns:', ...rateList.unknowns.map((unknown) => `  - ${unknown}`));
	if (report.failures.length > 0)
		lines.push('', `FAILED (${report.failures.length}):`, ...report.failures.map((failure) => `  - ${failure}`));
	else lines.push('', 'passed');
	return lines.join('\n');
}

export function formatRegression(
	baseline: DailyCostReport,
	seeded: DailyCostReport,
	rateList: DailyRates = rates,
): string {
	const lines = [
		'seeded regression against the same build without the seed',
		...changedClasses(baseline, seeded).map((line) => `  ${line}`),
	];
	for (const delta of regressionDeltas(baseline, seeded))
		lines.push(
			`  ${delta.day.padEnd(13)} +${delta.functionRuns} function runs a day, +${inC(delta.central, rateList)} modeled, ` +
				`+${inC(delta.settled, rateList)} at the settled factor`,
		);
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
	if (seed) console.log(`\n${formatRegression(await checkDailyCost(buildOutputSite(outputDir), storage), report)}`);
	process.exit(report.failures.length > 0 ? 1 : 0);
}
