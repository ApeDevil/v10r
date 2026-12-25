import { type DailyRates, dayCost } from '../daily-cost.ts';
import dailyRates from '../daily-rates.json' with { type: 'json' };
import { MODELED_DAYS, type ModeledDayName, REQUEST_CLASSES } from '../daily-workload.ts';
import assumptions from '../monthly-demand/assumptions.json' with { type: 'json' };
import { type AssumptionBound, assumptionValues, monthDemand } from '../monthly-demand/month-cost.ts';
import { MONTH_FIXTURES, type MonthFixture } from '../monthly-demand/month-fixtures.ts';
import type { EvidenceDay, HistoricalEvidence } from './evidence.ts';

const SECONDS_PER_HOUR = 3600;
const BYTES_PER_GB = 1e9;

type TrafficUnit = 'activeCpuHours' | 'memoryGbHours' | 'originGb';

const TRAFFIC_UNITS: readonly TrafficUnit[] = ['activeCpuHours', 'memoryGbHours', 'originGb'];

export function predictedTraffic(functionRuns: number, rates: DailyRates = dailyRates): Record<TrafficUnit, number> {
	const run = rates.functionRun;
	return {
		activeCpuHours: (functionRuns * run.activeCpuMs) / 1000 / SECONDS_PER_HOUR,
		memoryGbHours: (functionRuns * run.memoryGbSeconds) / SECONDS_PER_HOUR,
		originGb: (functionRuns * run.originKb * 1000) / BYTES_PER_GB,
	};
}

type TrafficEvidence = Pick<EvidenceDay, 'functionRuns'> & Record<TrafficUnit, number>;

function hasWholeTraffic(day: EvidenceDay): day is EvidenceDay & TrafficEvidence {
	return TRAFFIC_UNITS.every((unit) => day[unit] !== null);
}

function trafficUsd(day: TrafficEvidence, { traffic }: DailyRates = dailyRates): number {
	return (
		(day.functionRuns / traffic.invocations.per) * traffic.invocations.price +
		day.activeCpuHours * traffic.activeCpuHours.price +
		day.memoryGbHours * traffic.provisionedMemoryGbHours.price +
		day.originGb * traffic.originTransferGb.price
	);
}

function predictedRunUsd(functionRuns: number, rates: DailyRates): number {
	return trafficUsd({ functionRuns, ...predictedTraffic(functionRuns, rates) }, rates);
}

interface DayDiscrepancy {
	label: string;
	oneRevision: boolean;
	heldOut: boolean;
	functionRuns: number;
	traffic: Record<TrafficUnit, number | null>;
	runCost: number | null;
	functionStorage: number | null;
	build: number | null;
	priceList: number | null;
	total: Record<'mixRate' | 'settledFactor', number> | null;
}

const ratioTo = (observed: number | null, predicted: number | null) =>
	observed === null || !predicted ? null : observed / predicted;

export function dayDiscrepancy(day: EvidenceDay, rates: DailyRates = dailyRates): DayDiscrepancy {
	const { storage, build, functionRun } = rates;
	const predicted = predictedTraffic(day.functionRuns, rates);
	const { retainedDeployments, functionBundleGb, functionStorageGb, releases, buildMinutes, meteredUsd } = day;
	const observedTrafficUsd = hasWholeTraffic(day) ? trafficUsd(day, rates) : null;
	const predictedTotal = (runFactor: number) => {
		if (retainedDeployments === null || functionBundleGb === null || releases === null) return null;
		const { parts } = dayCost(
			{ requests: 0, functionRuns: day.functionRuns, fileGb: 0 },
			{ functionBytes: functionBundleGb * BYTES_PER_GB, staticBytes: 0 },
			{ retained: retainedDeployments - releases, deploys: releases, runFactor },
			rates,
		);
		return parts.compute + parts.transfer + parts.functionStorage + parts.build;
	};
	const totalAt = (runFactor: number) => ratioTo(meteredUsd, predictedTotal(runFactor));
	const [mixRate, settledFactor] = [totalAt(1), totalAt(functionRun.settled.factor)];
	return {
		label: day.label,
		oneRevision: day.revisions === 1,
		heldOut: day.calibrated.length === 0,
		functionRuns: day.functionRuns,
		traffic: {
			activeCpuHours: ratioTo(day.activeCpuHours, predicted.activeCpuHours),
			memoryGbHours: ratioTo(day.memoryGbHours, predicted.memoryGbHours),
			originGb: ratioTo(day.originGb, predicted.originGb),
		},
		runCost: ratioTo(observedTrafficUsd, predictedRunUsd(day.functionRuns, rates)),
		functionStorage: ratioTo(
			functionStorageGb,
			retainedDeployments === null || functionBundleGb === null
				? null
				: retainedDeployments * functionBundleGb * storage.billedPerRawFunctionGb.ratio,
		),
		build: ratioTo(buildMinutes, releases === null ? null : releases * build.minutesPerDeploy),
		priceList: ratioTo(
			meteredUsd,
			observedTrafficUsd === null || functionStorageGb === null || buildMinutes === null
				? null
				: observedTrafficUsd +
						functionStorageGb * storage.functionStorageGbDay.price +
						buildMinutes * build.pricePerMinute,
		),
		total: mixRate === null || settledFactor === null ? null : { mixRate, settledFactor },
	};
}

interface VolumeBand {
	from: number;
	to: number;
}

const VOLUME_BANDS: readonly VolumeBand[] = [
	{ from: 0, to: 2_000 },
	{ from: 2_000, to: 5_000 },
	{ from: 5_000, to: 50_000 },
	{ from: 50_000, to: Number.POSITIVE_INFINITY },
];

interface FactorSpread {
	low: number;
	median: number;
	high: number;
}

interface BandFactor extends VolumeBand, FactorSpread {
	days: number;
}

function median(sorted: readonly number[]): number {
	const middle = Math.floor(sorted.length / 2);
	return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

export function factorByVolume(
	days: readonly DayDiscrepancy[],
	bands: readonly VolumeBand[] = VOLUME_BANDS,
): BandFactor[] {
	return bands.flatMap((band) => {
		const factors = days
			.filter(({ functionRuns }) => functionRuns >= band.from && functionRuns < band.to)
			.flatMap(({ runCost }) => (runCost === null ? [] : [runCost]))
			.sort((a, b) => a - b);
		if (factors.length === 0) return [];
		return [{ ...band, days: factors.length, low: factors[0], median: median(factors), high: factors.at(-1) ?? 0 }];
	});
}

const DECLARED_ANSWERS = REQUEST_CLASSES.map((requestClass) => ({
	name: requestClass.name,
	address: requestClass.address,
	expect: requestClass.expect,
	hops: [requestClass.expect],
	functionRuns: requestClass.expect === 'function' ? 1 : 0,
	fileBytes: 0,
}));

function declaredDemand(days: MonthFixture['days'], bound: AssumptionBound) {
	return monthDemand({ name: 'normal', description: '', days }, DECLARED_ANSWERS, assumptionValues(bound));
}

interface MonthRepricing {
	month: MonthFixture['name'];
	uncoveredRunShare: number;
	shareOfConstantFactor: FactorSpread;
	eurPerDayChange: FactorSpread;
}

export function repriceMonth(
	{ name, days }: MonthFixture,
	bands: readonly BandFactor[],
	rates: DailyRates = dailyRates,
): MonthRepricing {
	const constant = rates.functionRun.settled.factor;
	let runs = 0;
	let uncovered = 0;
	const weighted = { low: 0, median: 0, high: 0 };
	for (const kind of days) {
		const perDay = declaredDemand([{ ...kind, count: 1 }], 'central').functionRuns;
		const total = perDay * kind.count;
		const band = bands.find(({ from, to }) => perDay >= from && perDay < to);
		runs += total;
		if (!band) uncovered += total;
		for (const end of ['low', 'median', 'high'] as const) weighted[end] += total * (band?.[end] ?? constant);
	}
	const spread = (of: (factoredRuns: number) => number) => ({
		low: of(weighted.low),
		median: of(weighted.median),
		high: of(weighted.high),
	});
	const eurPerRun = predictedRunUsd(1, rates) / assumptionValues('central').usdPerEur;
	return {
		month: name,
		uncoveredRunShare: uncovered / runs,
		shareOfConstantFactor: spread((factoredRuns) => factoredRuns / (runs * constant)),
		eurPerDayChange: spread(
			(factoredRuns) => ((factoredRuns - runs * constant) * eurPerRun) / assumptions.daysPerMonth,
		),
	};
}

type DemandMeasure = 'functionRuns' | 'edgeRequests' | 'databaseAwakeHours';

interface DemandComparison {
	label: string;
	day: ModeledDayName;
	ratios: Record<DemandMeasure, number | null>;
}

export function compareDemand(
	day: EvidenceDay,
	names: readonly ModeledDayName[] = ['quiet', 'ordinary'],
): DemandComparison[] {
	return MODELED_DAYS.filter(({ name }) => names.includes(name)).map(({ name }) => {
		const modeled = declaredDemand([{ day: name, count: 1, visitorMultiple: 1 }], 'central');
		return {
			label: day.label,
			day: name,
			ratios: {
				functionRuns: ratioTo(day.functionRuns, modeled.functionRuns),
				edgeRequests: ratioTo(day.edgeRequests, modeled.requests),
				databaseAwakeHours: ratioTo(day.databaseAwakeHours, modeled.awakeHours),
			},
		};
	});
}

interface QuotaPace {
	quota: 'database compute' | 'Redis commands' | 'CDN requests';
	observedShare: number | null;
	modeledShare: Record<AssumptionBound, number>;
}

export function comparePace(evidence: HistoricalEvidence, month: MonthFixture = MONTH_FIXTURES[0]): QuotaPace[] {
	const { neon, upstash, cdn, daysPerMonth } = assumptions;
	const modeled = (share: (bound: AssumptionBound) => number) => ({
		low: share('low'),
		central: share('central'),
		high: share('high'),
	});
	const aMonth = (used: number | undefined, days: number | undefined, allowance: number) =>
		used === undefined || !days ? null : ((used / days) * daysPerMonth) / allowance;
	const { databasePeriod, redisPeriod, cdnPeriod } = evidence;
	return [
		{
			quota: 'database compute',
			observedShare: aMonth(databasePeriod?.computeUnitHours, databasePeriod?.days, neon.computeUnitHours),
			modeledShare: modeled(
				(bound) => (declaredDemand(month.days, bound).awakeHours * neon.computeUnits) / neon.computeUnitHours,
			),
		},
		{
			quota: 'Redis commands',
			observedShare: aMonth(redisPeriod?.commands, redisPeriod?.days, upstash.commands),
			modeledShare: modeled(
				(bound) =>
					(declaredDemand(month.days, bound).redisCalls * assumptionValues(bound).redisCommandsPerCall) /
					upstash.commands,
			),
		},
		{
			quota: 'CDN requests',
			observedShare: aMonth(cdnPeriod?.requests, cdnPeriod?.days, cdn.includedRequests),
			modeledShare: modeled((bound) => declaredDemand(month.days, bound).requests / cdn.includedRequests),
		},
	];
}

interface Reconciliation {
	origin: HistoricalEvidence['origin'];
	days: DayDiscrepancy[];
	excluded: string[];
	bands: BandFactor[];
	months: MonthRepricing[];
	demand: DemandComparison[];
	quotas: QuotaPace[];
	missing: string[];
	financialVerification: 'open';
}

const OPTIONAL_UNITS = [
	...TRAFFIC_UNITS,
	'functionStorageGb',
	'retainedDeployments',
	'functionBundleGb',
	'releases',
	'buildMinutes',
	'meteredUsd',
	'edgeRequests',
	'databaseAwakeHours',
] as const satisfies readonly (keyof EvidenceDay)[];

function missingEvidence(evidence: HistoricalEvidence): string[] {
	const settled = evidence.days.filter((day) => day.state === 'settled');
	const missing = OPTIONAL_UNITS.flatMap((unit) => {
		const known = settled.filter((day) => day[unit] !== null).length;
		return known === settled.length ? [] : [`${unit}: known for ${known} of ${settled.length} settled days`];
	});
	for (const period of ['databasePeriod', 'redisPeriod', 'cdnPeriod'] as const)
		if (evidence[period] === null) missing.push(`${period}: no reading`);
	missing.push(
		'Deployment Storage: billed for the team, never split by project',
		'two settled days on the revision now live: the open check of #307, which this input cannot stand in for',
	);
	return missing;
}

export function reconcile(evidence: HistoricalEvidence, rates: DailyRates = dailyRates): Reconciliation {
	const settled = evidence.days.filter((day) => day.state === 'settled');
	const days = settled.map((day) => dayDiscrepancy(day, rates));
	const bands = factorByVolume(days);
	return {
		origin: evidence.origin,
		days,
		excluded: evidence.days.filter((day) => day.state === 'partial').map(({ label }) => label),
		bands,
		months: MONTH_FIXTURES.map((month) => repriceMonth(month, bands, rates)),
		demand: evidence.days
			.filter((day) => day.edgeRequests !== null || day.databaseAwakeHours !== null)
			.flatMap((day) => compareDemand(day)),
		quotas: comparePace(evidence),
		missing: missingEvidence(evidence),
		financialVerification: 'open',
	};
}
