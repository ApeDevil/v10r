import { CRAWLER_CLIENT } from '../crawl-regression.ts';
import {
	type BuildStorage,
	type ClassAnswer,
	type CostPart,
	type DailyRates,
	dayCost,
	retainedAtCadence,
} from '../daily-cost.ts';
import dailyRates from '../daily-rates.json' with { type: 'json' };
import { REQUEST_CLASSES, type RequestClass } from '../daily-workload.ts';
import assumptions from './assumptions.json' with { type: 'json' };
import type { MonthFixture } from './month-fixtures.ts';

export type MonthAssumptions = typeof assumptions;
export type AssumptionName = keyof MonthAssumptions['ranges'];
export type AssumptionValues = Record<AssumptionName, number>;
export type AssumptionBound = 'low' | 'central' | 'high';

const GB = 1e9;
const MINUTES_PER_HOUR = 60;
const HOURS_PER_DAY = 24;
const DAYS_PER_WEEK = 7;

export const ASSUMPTION_NAMES = Object.keys(assumptions.ranges) as AssumptionName[];

export function assumptionValues(bound: AssumptionBound, list: MonthAssumptions = assumptions): AssumptionValues {
	return Object.fromEntries(
		ASSUMPTION_NAMES.map((name) => [name, list.ranges[name][bound]]),
	) as unknown as AssumptionValues;
}

export interface MonthDemand {
	requests: number;
	functionRuns: number;
	transferGb: number;
	awakeHours: number;
	redisCalls: number;
}

const byCrawler = (requestClass: RequestClass) => requestClass.client === CRAWLER_CLIENT;

function requestsOfClass(
	requestClass: RequestClass,
	{ day, visitorMultiple }: MonthFixture['days'][number],
	values: AssumptionValues,
): number {
	const standing = requestClass.perDay.idle ?? 0;
	const count = requestClass.perDay[day] ?? 0;
	if (byCrawler(requestClass) && requestClass.expect === 'file') return count * values.crawlerFactor;
	return standing + (count - standing) * visitorMultiple * values.visitorFactor;
}

export function awakeHours(
	visitorQueries: number,
	crawlerQueries: number,
	visitingHours: number,
	suspendAfterMinutes: number,
): number {
	const idleHours = suspendAfterMinutes / MINUTES_PER_HOUR;
	const awakeShare = (queriesPerHour: number) => 1 - Math.exp(-queriesPerHour * idleHours);
	const crawlerRate = crawlerQueries / HOURS_PER_DAY;
	return (
		visitingHours * awakeShare(visitorQueries / visitingHours + crawlerRate) +
		(HOURS_PER_DAY - visitingHours) * awakeShare(crawlerRate)
	);
}

export function monthDemand(
	month: MonthFixture,
	answers: readonly ClassAnswer[],
	values: AssumptionValues,
	list: MonthAssumptions = assumptions,
	classes: readonly RequestClass[] = REQUEST_CLASSES,
): MonthDemand {
	const total: MonthDemand = { requests: 0, functionRuns: 0, transferGb: 0, awakeHours: 0, redisCalls: 0 };
	for (const days of month.days) {
		let visitorQueries = 0;
		let crawlerQueries = 0;
		for (const [index, requestClass] of classes.entries()) {
			const answer = answers[index];
			const count = requestsOfClass(requestClass, days, values);
			const crawled = byCrawler(requestClass) && answer.functionRuns === 0;
			const rendered = crawled ? count * values.crawlerFunctionShare : 0;
			total.requests += days.count * count * answer.hops.length;
			total.functionRuns += days.count * (count * answer.functionRuns + rendered);
			total.transferGb += (days.count * count * answer.fileBytes * values.compressedShare) / GB;
			crawlerQueries += rendered * list.crawlerDatabaseShare;
			if (answer.functionRuns > 0) {
				const work = list.classWork[requestClass.name as keyof MonthAssumptions['classWork']];
				if (!work) throw new Error(`monthly demand: no service work declared for ${requestClass.name}`);
				visitorQueries += count * work.database;
				total.redisCalls += days.count * count * work.redis;
			}
		}
		total.awakeHours +=
			days.count * awakeHours(visitorQueries, crawlerQueries, values.visitingHours, list.neon.suspendAfterMinutes);
	}
	return total;
}

function ratesAtStorageBound(values: AssumptionValues, rates: DailyRates): DailyRates {
	const { low, high, basis } = rates.storage.deploymentStorageDayPerDeployment;
	const price = low + (high - low) * values.deploymentStorageBound;
	return {
		...rates,
		storage: { ...rates.storage, deploymentStorageDayPerDeployment: { low: price, high: price, basis } },
	};
}

export interface ReleaseHabit {
	releasesPerWeek: number;
	retained: number;
}

export interface MeteredMonth {
	parts: Record<CostPart, number>;
	usd: number;
}

export function meteredMonth(
	functionRuns: number,
	storage: BuildStorage,
	habit: ReleaseHabit,
	values: AssumptionValues,
	list: MonthAssumptions = assumptions,
	rates: DailyRates = dailyRates,
): MeteredMonth {
	const { parts } = dayCost(
		{ requests: 0, functionRuns: functionRuns / list.daysPerMonth, fileGb: 0 },
		storage,
		{ retained: habit.retained, deploys: habit.releasesPerWeek / DAYS_PER_WEEK, runFactor: values.runFactor },
		ratesAtStorageBound(values, rates),
	);
	const month = Object.fromEntries(
		Object.entries(parts).map(([part, usd]) => [part, usd * list.daysPerMonth]),
	) as MeteredMonth['parts'];
	return { parts: month, usd: Object.values(month).reduce((sum, usd) => sum + usd, 0) };
}

export interface QuotaUse {
	share: number;
	lastsDays: number | null;
}

function quotaUse(used: number, allowance: number, days: number): QuotaUse {
	const share = used / allowance;
	return { share, lastsDays: share > 1 ? days / share : null };
}

export interface MonthResult {
	name: MonthFixture['name'];
	demand: MonthDemand;
	habit: ReleaseHabit;
	metered: MeteredMonth;
	eurPerDay: number;
	creditShare: number;
	neon: QuotaUse;
	upstash: QuotaUse;
	cdnRequests: QuotaUse;
	cdnTransfer: QuotaUse;
	cdnOnDemandUsd: number;
}

export function modelMonth(
	month: MonthFixture,
	answers: readonly ClassAnswer[],
	storage: BuildStorage,
	values: AssumptionValues,
	list: MonthAssumptions = assumptions,
	rates: DailyRates = dailyRates,
): MonthResult {
	const demand = monthDemand(month, answers, values, list);
	const habit = {
		releasesPerWeek: values.releasesPerWeek,
		retained: retainedAtCadence(values.releasesPerWeek, rates),
	};
	const metered = meteredMonth(demand.functionRuns, storage, habit, values, list, rates);
	const days = list.daysPerMonth;
	return {
		name: month.name,
		demand,
		habit,
		metered,
		eurPerDay: metered.usd / values.usdPerEur / days,
		creditShare: metered.usd / list.vercelCreditUsd,
		neon: quotaUse(demand.awakeHours * list.neon.computeUnits, list.neon.computeUnitHours, days),
		upstash: quotaUse(demand.redisCalls * values.redisCommandsPerCall, list.upstash.commands, days),
		cdnRequests: quotaUse(demand.requests, list.cdn.includedRequests, days),
		cdnTransfer: quotaUse(demand.transferGb, list.cdn.includedGb, days),
		cdnOnDemandUsd:
			(demand.requests / 1e6) * list.cdn.onDemandUsdPerMillionRequests + demand.transferGb * list.cdn.onDemandUsdPerGb,
	};
}

export interface AssumptionSwing {
	name: AssumptionName;
	low: MonthResult;
	high: MonthResult;
}

export function assumptionSwings(
	month: MonthFixture,
	answers: readonly ClassAnswer[],
	storage: BuildStorage,
	list: MonthAssumptions = assumptions,
	rates: DailyRates = dailyRates,
): AssumptionSwing[] {
	const central = assumptionValues('central', list);
	const at = (name: AssumptionName, bound: AssumptionBound) =>
		modelMonth(month, answers, storage, { ...central, [name]: list.ranges[name][bound] }, list, rates);
	return ASSUMPTION_NAMES.map((name) => ({ name, low: at(name, 'low'), high: at(name, 'high') })).sort(
		(a, b) => Math.abs(b.high.eurPerDay - b.low.eurPerDay) - Math.abs(a.high.eurPerDay - a.low.eurPerDay),
	);
}

export function affordableRunsPerDay(
	storage: BuildStorage,
	habit: ReleaseHabit,
	values: AssumptionValues,
	list: MonthAssumptions = assumptions,
	rates: DailyRates = dailyRates,
): number | null {
	const budgetUsd = list.dailyAmbitionEur * values.usdPerEur * list.daysPerMonth;
	const standing = meteredMonth(0, storage, habit, values, list, rates).usd;
	const perRun = meteredMonth(1, storage, habit, values, list, rates).usd - standing;
	return standing > budgetUsd ? null : (budgetUsd - standing) / perRun / list.daysPerMonth;
}
