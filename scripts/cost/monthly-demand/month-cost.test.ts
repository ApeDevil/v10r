import { describe, expect, it } from 'vitest';
import { BROWSER_CLIENT, CRAWLER_CLIENT } from '../crawl-regression.ts';
import type { ClassAnswer } from '../daily-cost.ts';
import dailyRates from '../daily-rates.json' with { type: 'json' };
import { MODELED_DAYS, REQUEST_CLASSES, type RequestClass } from '../daily-workload.ts';
import assumptions from './assumptions.json' with { type: 'json' };
import {
	affordableRunsPerDay,
	assumptionSwings,
	assumptionValues,
	awakeHours,
	meteredMonth,
	modelMonth,
	monthDemand,
} from './month-cost.ts';
import { MONTH_FIXTURES, type MonthFixture } from './month-fixtures.ts';

const PER_DAY = { idle: 0, quiet: 100, ordinary: 200, 'crawler-wave': 200, 'deploy-day': 200 };
const PAGE: RequestClass = {
	name: 'home page',
	address: '/',
	client: BROWSER_CLIENT,
	expect: 'file',
	why: '',
	perDay: PER_DAY,
};
const CONSENT: RequestClass = { ...PAGE, name: 'consent choice', address: '/api/consent', expect: 'function' };
const PING: RequestClass = {
	...PAGE,
	name: 'MCP keep-alive',
	address: '/api/mcp/public',
	expect: 'function',
	perDay: { idle: 48, quiet: 48, ordinary: 48, 'crawler-wave': 48, 'deploy-day': 48 },
};
const CRAWLED: RequestClass = {
	...PAGE,
	name: 'crawler on records',
	address: '/ontology/toasts',
	client: CRAWLER_CLIENT,
	perDay: { idle: 1_000, quiet: 1_000, ordinary: 1_000, 'crawler-wave': 11_000, 'deploy-day': 1_000 },
};
const CLASSES = [PAGE, CONSENT, PING, CRAWLED];
const answerOf = (requestClass: RequestClass): ClassAnswer => ({
	...requestClass,
	hops: [requestClass.expect],
	functionRuns: requestClass.expect === 'function' ? 1 : 0,
	fileBytes: requestClass.expect === 'file' ? 1_000_000 : 0,
});
const ANSWERS = CLASSES.map(answerOf);
const EXACT = {
	...assumptionValues('central'),
	visitorFactor: 1,
	crawlerFactor: 1,
	crawlerFunctionShare: 0.01,
	compressedShare: 0.5,
	usdPerEur: 1,
	runFactor: 1,
	deploymentStorageBound: 1,
};

const ROUND_RATES = {
	...dailyRates,
	traffic: {
		...dailyRates.traffic,
		invocations: { per: 1_000_000, price: 1, basis: '' },
		activeCpuHours: { per: 1, price: 0.36, basis: '' },
		provisionedMemoryGbHours: { per: 1, price: 0.036, basis: '' },
		originTransferGb: { per: 1, price: 0.1, basis: '' },
	},
	functionRun: { ...dailyRates.functionRun, activeCpuMs: 10, originKb: 10, memoryGbSeconds: 0.1 },
	storage: {
		...dailyRates.storage,
		functionStorageGbDay: { price: 0.01, basis: '' },
		billedPerRawFunctionGb: { ratio: 0.5, basis: '' },
		deploymentStorageDayPerDeployment: { low: 0, high: 0.001, basis: '' },
	},
	build: { minutesPerDeploy: 5, pricePerMinute: 0.01, basis: '' },
};
const STORAGE = { functionBytes: 200_000_000, staticBytes: 0 };

describe('monthly demand', () => {
	it('adds the days of a month: 20 quiet, 9 ordinary, 1 at ten times the visitors', () => {
		const month: MonthFixture = {
			name: 'burst',
			description: '',
			days: [
				{ day: 'quiet', count: 20, visitorMultiple: 1 },
				{ day: 'ordinary', count: 9, visitorMultiple: 1 },
				{ day: 'ordinary', count: 1, visitorMultiple: 10 },
			],
		};
		const demand = monthDemand(month, ANSWERS, EXACT, assumptions, CLASSES);
		const pages = 20 * 100 + 9 * 200 + 2_000;
		expect(pages).toBe(5_800);
		expect(demand.requests).toBeCloseTo(5_800 + 5_800 + 30 * 48 + 30 * 1_000);
		expect(demand.functionRuns).toBeCloseTo(5_800 + 1_440 + 300);
		expect(demand.transferGb).toBeCloseTo((5_800 + 30_000) * 0.0005);
		expect(demand.redisCalls).toBeCloseTo(5_800 + 1_440);
	});

	it('grows crawler demand without visitors in a crawler month', () => {
		const days = [{ day: 'crawler-wave' as const, count: 1, visitorMultiple: 1 }];
		const month: MonthFixture = { name: 'crawler-heavy', description: '', days };
		const demand = monthDemand(month, ANSWERS, EXACT, assumptions, CLASSES);
		expect(demand.requests).toBeCloseTo(200 + 200 + 48 + 11_000);
		expect(demand.functionRuns).toBeCloseTo(200 + 48 + 110);
	});

	it('keeps the database awake for a share 1 - 1/e when one query is expected per idle limit', () => {
		expect(awakeHours(192, 0, 16, 5)).toBeCloseTo(16 * 0.632_12, 3);
		expect(awakeHours(0, 288, 16, 5)).toBeCloseTo(24 * 0.632_12, 3);
		expect(awakeHours(0, 0, 16, 5)).toBe(0);
		expect(awakeHours(1e6, 1e6, 16, 5)).toBeCloseTo(24);
	});

	it('refuses a function class whose service work is not declared', () => {
		const unknown = { ...CONSENT, name: 'new endpoint' };
		expect(() => monthDemand(MONTH_FIXTURES[0], [answerOf(unknown)], EXACT, assumptions, [unknown])).toThrow(
			'new endpoint',
		);
	});
});

describe('monthly cost', () => {
	it('prices a month by hand at round rates', () => {
		const { parts, usd } = meteredMonth(
			30_000,
			STORAGE,
			{ retained: 9, releasesPerWeek: 7 },
			EXACT,
			assumptions,
			ROUND_RATES,
		);
		expect(parts.compute).toBeCloseTo(0.03 + 0.03 + 0.03);
		expect(parts.transfer).toBeCloseTo(0.03);
		expect(parts.functionStorage).toBeCloseTo(10 * 0.1 * 0.01 * 30);
		expect(parts.deploymentStorage).toBeCloseTo(10 * 0.001 * 30);
		expect(parts.build).toBeCloseTo(5 * 0.01 * 30);
		expect(usd).toBeCloseTo(0.09 + 0.03 + 0.3 + 0.3 + 1.5);
	});

	it('finds the function runs a cent a day pays for, and none when standing cost exceeds it', () => {
		const nothingHeld = { retained: 0, releasesPerWeek: 0 };
		expect(affordableRunsPerDay(STORAGE, nothingHeld, EXACT, assumptions, ROUND_RATES)).toBeCloseTo(0.01 / 4e-6);
		const twoHeld = { retained: 2, releasesPerWeek: 0 };
		expect(affordableRunsPerDay(STORAGE, twoHeld, EXACT, assumptions, ROUND_RATES)).toBeCloseTo(0.006 / 4e-6);
		const sixHeld = { retained: 6, releasesPerWeek: 0 };
		expect(affordableRunsPerDay(STORAGE, sixHeld, EXACT, assumptions, ROUND_RATES)).toBeNull();
	});

	it('spends exactly the ambition at the runs it calls affordable', () => {
		const values = assumptionValues('central');
		const habit = { retained: 3, releasesPerWeek: 1 };
		const runs = affordableRunsPerDay(STORAGE, habit, values) ?? Number.NaN;
		const { usd } = meteredMonth(runs * assumptions.daysPerMonth, STORAGE, habit, values);
		expect(usd / values.usdPerEur / assumptions.daysPerMonth).toBeCloseTo(assumptions.dailyAmbitionEur, 10);
	});
});

describe('month fixtures and assumptions', () => {
	const answers = REQUEST_CLASSES.map(answerOf);

	it('covers the same number of days in every month, each a modeled day', () => {
		for (const month of MONTH_FIXTURES) {
			expect(month.days.reduce((sum, { count }) => sum + count, 0)).toBe(assumptions.daysPerMonth);
			for (const { day } of month.days) expect(MODELED_DAYS.map(({ name }) => name)).toContain(day);
		}
	});

	it('orders every assumption from its cheap end to its expensive end', () => {
		for (const month of MONTH_FIXTURES)
			for (const { name, low, high } of assumptionSwings(month, answers, STORAGE)) {
				expect(high.eurPerDay, name).toBeGreaterThanOrEqual(low.eurPerDay);
				expect(high.neon.share, name).toBeGreaterThanOrEqual(low.neon.share);
				expect(high.upstash.share, name).toBeGreaterThanOrEqual(low.upstash.share);
			}
	});

	it('says on which day a quota is spent, and nothing when it lasts', () => {
		const [normal] = MONTH_FIXTURES;
		const { cdnRequests, demand, cdnTransfer } = modelMonth(normal, answers, STORAGE, assumptionValues('central'));
		expect(cdnRequests.share).toBeCloseTo(demand.requests / assumptions.cdn.includedRequests);
		expect(cdnRequests.lastsDays).toBeCloseTo(assumptions.daysPerMonth / cdnRequests.share);
		const small = { ...assumptions, cdn: { ...assumptions.cdn, includedGb: 1e9 } };
		expect(cdnTransfer.share).toBeGreaterThan(0);
		expect(modelMonth(normal, answers, STORAGE, assumptionValues('central'), small).cdnTransfer.lastsDays).toBeNull();
	});
});
