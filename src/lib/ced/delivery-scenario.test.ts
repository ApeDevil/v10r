import { describe, expect, it } from 'vitest';
import {
	boundedScenario,
	DEFAULT_SCENARIO,
	type DeliveryScenario,
	SCENARIO_BOUNDS,
	walkOfScenario,
} from './delivery-scenario.ts';
import prices from './prices.json' with { type: 'json' };
import { type PriceList, pricedTotal, resourcesOfWalk, workloadCost } from './workload-cost.ts';

const list = prices as PriceList;
const resources = (scenario: DeliveryScenario, delivery: 'static' | 'cached' | 'dynamic') =>
	resourcesOfWalk(walkOfScenario(scenario, delivery));
const total = (scenario: DeliveryScenario, delivery: 'static' | 'cached' | 'dynamic') =>
	pricedTotal(workloadCost(resources(scenario, delivery), list)) ?? 0;

describe('delivery scenario', () => {
	it('a file runs no function and still costs requests and transfer', () => {
		const file = resources(DEFAULT_SCENARIO, 'static');
		expect(file.invocations).toBe(0);
		expect(file.activeCpuHours).toBe(0);
		expect(file.originTransferGb).toBe(0);
		expect(file.cdnRequests).toBe(1e6 * 6);
		expect(file.dataTransferGb).toBeCloseTo((1e6 * 325e3) / 1e9, 9);
		expect(total(DEFAULT_SCENARIO, 'static')).toBeGreaterThan(0);
	});

	it('a render per view runs a function per view', () => {
		const render = resources(DEFAULT_SCENARIO, 'dynamic');
		expect(render.invocations).toBe(1e6);
		expect(render.activeCpuHours).toBeCloseTo((1e6 * 90) / 3.6e6, 9);
		expect(render.originTransferGb).toBeCloseTo((1e6 * 25e3) / 1e9, 9);
	});

	it('a cache runs a function only on a miss', () => {
		const cached = resources(DEFAULT_SCENARIO, 'cached');
		expect(cached.invocations).toBeCloseTo(1e5, 6);
		// Every view is a CDN request and sends the same bytes whoever answers it.
		for (const delivery of ['static', 'dynamic'] as const) {
			expect(resources(DEFAULT_SCENARIO, delivery).cdnRequests).toBeCloseTo(cached.cdnRequests, 6);
			expect(resources(DEFAULT_SCENARIO, delivery).dataTransferGb).toBeCloseTo(cached.dataTransferGb, 9);
		}
	});

	it('meets the other two at the ends of the hit ratio', () => {
		const never = { ...DEFAULT_SCENARIO, cacheHitRatio: 0 };
		const always = { ...DEFAULT_SCENARIO, cacheHitRatio: 1 };
		expect(walkOfScenario(never, 'cached')).toEqual(walkOfScenario(never, 'dynamic'));
		expect(walkOfScenario(always, 'cached')).toEqual(walkOfScenario(always, 'static'));
	});

	it('orders the three by cost for a representative page', () => {
		expect(total(DEFAULT_SCENARIO, 'static')).toBeLessThan(total(DEFAULT_SCENARIO, 'cached'));
		expect(total(DEFAULT_SCENARIO, 'cached')).toBeLessThan(total(DEFAULT_SCENARIO, 'dynamic'));
	});

	it('grows linearly with demand', () => {
		const tenfold = { ...DEFAULT_SCENARIO, pageViews: 1e7 };
		for (const delivery of ['static', 'cached', 'dynamic'] as const) {
			expect(total(tenfold, delivery)).toBeCloseTo(total(DEFAULT_SCENARIO, delivery) * 10, 6);
		}
	});

	it('holds every input inside its bound', () => {
		const wild = boundedScenario({
			pageViews: Number.POSITIVE_INFINITY,
			documentKb: -5,
			assetRequests: 9.6e9,
			assetKb: Number.NaN,
			cacheHitRatio: 7,
			renderCpuMs: 0,
		});
		expect(wild.pageViews).toBe(SCENARIO_BOUNDS.pageViews.min);
		expect(wild.documentKb).toBe(SCENARIO_BOUNDS.documentKb.min);
		expect(wild.assetRequests).toBe(SCENARIO_BOUNDS.assetRequests.max);
		expect(wild.assetKb).toBe(SCENARIO_BOUNDS.assetKb.min);
		expect(wild.cacheHitRatio).toBe(1);
		expect(wild.renderCpuMs).toBe(SCENARIO_BOUNDS.renderCpuMs.min);
		expect(boundedScenario({ ...DEFAULT_SCENARIO, pageViews: 1e12 }).pageViews).toBe(SCENARIO_BOUNDS.pageViews.max);
		expect(boundedScenario({ ...DEFAULT_SCENARIO, pageViews: 2_500.4 }).pageViews).toBe(2_500);
	});

	it('stays finite at the largest bounded input', () => {
		const largest = boundedScenario({
			pageViews: SCENARIO_BOUNDS.pageViews.max,
			documentKb: SCENARIO_BOUNDS.documentKb.max,
			assetRequests: SCENARIO_BOUNDS.assetRequests.max,
			assetKb: SCENARIO_BOUNDS.assetKb.max,
			cacheHitRatio: 0,
			renderCpuMs: SCENARIO_BOUNDS.renderCpuMs.max,
		});
		for (const delivery of ['static', 'cached', 'dynamic'] as const)
			expect(Number.isFinite(total(largest, delivery))).toBe(true);
	});
});
