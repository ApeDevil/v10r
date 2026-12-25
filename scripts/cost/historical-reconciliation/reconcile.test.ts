import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import dailyRates from '../daily-rates.json' with { type: 'json' };
import { MONTH_FIXTURES } from '../monthly-demand/month-fixtures.ts';
import { type EvidenceDay, type HistoricalEvidence, parseEvidence } from './evidence.ts';
import { comparePace, dayDiscrepancy, factorByVolume, predictedTraffic, reconcile, repriceMonth } from './reconcile.ts';

const templateText = readFileSync(new URL('./evidence-template.json', import.meta.url), 'utf8');
const template = () => JSON.parse(templateText);
const MIX_RATE_DAY: EvidenceDay = {
	label: 'day-1',
	state: 'settled',
	revisions: 1,
	calibrated: [],
	functionRuns: 100_000,
	...predictedTraffic(100_000),
	functionStorageGb: 20 * 0.3 * 0.34,
	retainedDeployments: 20,
	functionBundleGb: 0.3,
	releases: 2,
	buildMinutes: 8,
	meteredUsd: 0.06 + 0.14311 + 0.0266 + 0.0972 + 0.0068136 + 0.028,
	edgeRequests: null,
	databaseAwakeHours: null,
};
const evidenceOf = (...days: EvidenceDay[]): HistoricalEvidence => ({
	origin: 'synthetic',
	days,
	databasePeriod: null,
	redisPeriod: null,
	cdnPeriod: null,
});

describe('historical reconciliation, checked by hand', () => {
	it('predicts 0.78 CPU hours, 1.75 GB-hours and 1.2 GB for 100,000 runs of the December mix', () => {
		const { activeCpuHours, memoryGbHours, originGb } = predictedTraffic(100_000);
		expect(activeCpuHours).toBeCloseTo(0.7778, 4);
		expect(memoryGbHours).toBeCloseTo(1.75, 6);
		expect(originGb).toBeCloseTo(1.2, 6);
	});

	it('finds no discrepancy in a day that is exactly what the model says', () => {
		const day = dayDiscrepancy(MIX_RATE_DAY);
		for (const ratio of [...Object.values(day.traffic), day.runCost, day.functionStorage, day.build])
			expect(ratio).toBeCloseTo(1, 6);
		expect(day.priceList).toBeCloseTo(1, 4);
		expect(day.total?.mixRate).toBeCloseTo(1, 4);
	});

	it('recovers a planted discrepancy in the unit that carries it and in no other', () => {
		const day = dayDiscrepancy({ ...MIX_RATE_DAY, activeCpuHours: predictedTraffic(100_000).activeCpuHours * 3 });
		expect(day.traffic.activeCpuHours).toBeCloseTo(3, 6);
		expect(day.traffic.memoryGbHours).toBeCloseTo(1, 6);
		expect(day.traffic.originGb).toBeCloseTo(1, 6);
		expect(day.runCost).toBeCloseTo((0.32691 + 2 * 0.14311) / 0.32691, 3);
	});

	it('shows a billed total that the unit prices do not explain', () => {
		const billedTwice = { ...MIX_RATE_DAY, meteredUsd: (MIX_RATE_DAY.meteredUsd ?? 0) * 2 };
		expect(dayDiscrepancy(billedTwice).priceList).toBeCloseTo(2, 3);
	});

	it('keeps an absent unit unknown and lists it', () => {
		const withoutCpu = { ...MIX_RATE_DAY, activeCpuHours: null };
		const day = dayDiscrepancy(withoutCpu);
		expect(day.traffic.activeCpuHours).toBeNull();
		expect(day.runCost).toBeNull();
		expect(day.priceList).toBeNull();
		const { missing, bands } = reconcile(evidenceOf(withoutCpu));
		expect(missing).toContain('activeCpuHours: known for 0 of 1 settled days');
		expect(bands).toEqual([]);
	});

	it('leaves an unsettled day out of every unit comparison', () => {
		const result = reconcile(evidenceOf(MIX_RATE_DAY, { ...MIX_RATE_DAY, label: 'day-2', state: 'partial' }));
		expect(result.days.map(({ label }) => label)).toEqual(['day-1']);
		expect(result.excluded).toEqual(['day-2']);
	});

	it('marks a day that calibrated the model, so its agreement is not taken for a check', () => {
		expect(dayDiscrepancy(MIX_RATE_DAY).heldOut).toBe(true);
		expect(dayDiscrepancy({ ...MIX_RATE_DAY, calibrated: ['runFactor'] }).heldOut).toBe(false);
	});

	it('takes the low, median and high day of a volume band, and puts a day on the edge in the upper one', () => {
		const at = (functionRuns: number, runCost: number) => ({
			...dayDiscrepancy(MIX_RATE_DAY),
			functionRuns,
			runCost,
		});
		const bands = factorByVolume([at(100, 8), at(1_999, 6), at(2_000, 4), at(2_500, 5), at(3_000, 9)]);
		expect(bands).toEqual([
			{ from: 0, to: 2_000, days: 2, low: 6, median: 7, high: 8 },
			{ from: 2_000, to: 5_000, days: 3, low: 4, median: 5, high: 9 },
		]);
	});

	it('changes nothing in a month when every band has the constant factor, and halves it at half the factor', () => {
		const constant = dailyRates.functionRun.settled.factor;
		const bandAt = (factor: number) => [
			{ from: 0, to: Number.POSITIVE_INFINITY, days: 1, low: factor, median: factor, high: factor },
		];
		for (const month of MONTH_FIXTURES) {
			expect(repriceMonth(month, bandAt(constant)).shareOfConstantFactor.median).toBeCloseTo(1, 9);
			expect(repriceMonth(month, bandAt(constant)).eurPerDayChange.median).toBeCloseTo(0, 9);
			expect(repriceMonth(month, bandAt(constant / 2)).shareOfConstantFactor.median).toBeCloseTo(0.5, 9);
			expect(repriceMonth(month, []).uncoveredRunShare).toBe(1);
			expect(repriceMonth(month, []).shareOfConstantFactor.median).toBeCloseTo(1, 9);
		}
	});

	it('scales a period to 30 days: 40 of 100 compute hours in 10 days is 120 %', () => {
		const [database, redis] = comparePace({
			...evidenceOf(MIX_RATE_DAY),
			databasePeriod: { days: 10, computeUnitHours: 40 },
		});
		expect(database.observedShare).toBeCloseTo(1.2, 9);
		expect(redis.observedShare).toBeNull();
	});

	it('agrees with the database share that #531 published', () => {
		const [database] = comparePace(evidenceOf(MIX_RATE_DAY));
		expect(database.modeledShare.low).toBeCloseTo(0.58, 2);
		expect(database.modeledShare.central).toBeCloseTo(1.46, 2);
		expect(database.modeledShare.high).toBeCloseTo(1.8, 2);
	});
});

describe('the evidence template', () => {
	it('is accepted, is labeled synthetic and never closes the financial verification', () => {
		const result = reconcile(parseEvidence(templateText));
		expect(result.origin).toBe('synthetic');
		expect(result.financialVerification).toBe('open');
	});

	it.each([
		['a project name', { project: 'private-name' }],
		['a date as the label', { label: '2026-12-20' }],
		['a revision in place of a count', { revisions: 'abc1234' }],
		['a negative amount', { activeCpuHours: -1 }],
		['a unit left out', { originGb: undefined }],
		['a calibration it does not know', { calibrated: ['guess'] }],
	])('refuses %s without repeating it', (_, change) => {
		const evidence = template();
		Object.assign(evidence.days[0], change);
		const refuse = () => parseEvidence(JSON.stringify(evidence));
		expect(refuse).toThrow(/historical evidence refused/);
		expect(refuse).not.toThrow(/private-name|2026-12-20|abc1234/);
	});

	it('refuses a period with a field of its own', () => {
		const evidence = template();
		evidence.databasePeriod.endpoint = 'private-name';
		expect(() => parseEvidence(JSON.stringify(evidence))).toThrow(/databasePeriod/);
	});
});
