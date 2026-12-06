import { describe, expect, it } from 'vitest';
import prices from './prices.json' with { type: 'json' };
import { type PriceList, pricedTotal, resourcesOfWalk, workloadCost } from './workload-cost.ts';

describe('workload cost', () => {
	// Function runs, CPU and bytes of the December 2026 walk that honours nothing, after a record's
	// readings moved into its file (docs/foundation/cost-efficient-design.md); the file count is
	// a round number for the test, not a measurement.
	const walk = resourcesOfWalk({
		file: 20_000,
		function: 5_871,
		route: 0,
		fileBytes: 0,
		functionBytes: 22_100_000,
		functionCpuMs: 9_000,
	});

	it('turns a walk into provider-independent units', () => {
		expect(walk.invocations).toBe(5_871);
		expect(walk.activeCpuHours).toBeCloseTo(0.0025, 6);
		expect(walk.cdnRequests).toBe(25_871);
		expect(walk.originTransferGb).toBeCloseTo(0.0221, 6);
	});

	it('prices each unit apart and scales with demand', () => {
		const once = workloadCost(walk, prices as PriceList);
		const daily = workloadCost(walk, prices as PriceList, 30);
		const invocations = once.find((line) => line.unit === 'invocations');
		expect(invocations?.cost).toBeCloseTo((5_871 / 1e6) * 0.6, 9);
		for (const [i, line] of daily.entries()) expect(line.cost).toBeCloseTo((once[i].cost ?? 0) * 30, 9);
	});

	it('says when it has no price instead of counting zero', () => {
		const lines = workloadCost(walk, { checked: 'x', currency: 'USD', units: {} });
		expect(lines.every((line) => line.cost === null)).toBe(true);
		expect(pricedTotal(lines)).toBeNull();
	});

	it('totals the priced lines and nothing else', () => {
		const lines = workloadCost(walk, prices as PriceList);
		expect(pricedTotal(lines)).toBeCloseTo(
			lines.reduce((sum, line) => sum + (line.cost ?? 0), 0),
			12,
		);
	});

	it('names its date and sources', () => {
		expect(prices.checked).toMatch(/^\d{4}-\d{2}-\d{2}$/);
		expect(prices.sources.length).toBeGreaterThan(0);
	});
});
