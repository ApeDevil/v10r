import { describe, expect, it } from 'vitest';
import { type ChargeRecord, readChargeExport, unitDay, unitTable } from './billing-units.ts';

const DAY = { ChargePeriodStart: '2026-12-09T08:00:00.000Z', ChargePeriodEnd: '2026-12-10T08:00:00.000Z' };

function charge(
	ServiceName: string,
	ConsumedQuantity: number | null,
	ConsumedUnit: string,
	cost: { billed: number; effective?: number },
	ProjectName = 'site',
): ChargeRecord {
	return {
		...DAY,
		ServiceName,
		ConsumedQuantity,
		ConsumedUnit,
		BilledCost: cost.billed,
		EffectiveCost: cost.effective ?? cost.billed,
		ListCost: cost.effective ?? cost.billed,
		BillingCurrency: 'USD',
		ChargeCategory: 'Usage',
		ChargeClass: null,
		Tags: { ProjectName },
	};
}

const quietDay = [
	charge('Function Invocations', 2_000, 'Invocations', { billed: 0.0012 }),
	charge('Fluid Active CPU', 0.1, 'hour', { billed: 0.0128 }),
	charge('Fast Origin Transfer', 0.06, 'gigabyte', { billed: 0.0036 }),
	charge('Fluid Provisioned Memory', 0.4, 'gigabyte-hour', { billed: 0.0042 }),
	charge('CDN Requests', 900, 'Requests', { billed: 0 }),
	charge('Function Invocations', 50, 'Invocations', { billed: 0.00003 }, 'other'),
];

function sampled(
	records: ChargeRecord[],
	byService: { serviceName: string; effectiveCost: number; recordCount: number }[],
) {
	return JSON.stringify({
		result: {
			summary: {
				periodStart: DAY.ChargePeriodStart,
				periodEnd: DAY.ChargePeriodEnd,
				recordCount: byService.reduce((sum, entry) => sum + entry.recordCount, 0),
			},
			byService,
			sample: records,
		},
	});
}

describe('a complete export', () => {
	const day = unitDay(readChargeExport(quietDay.map((record) => JSON.stringify(record)).join('\n')), 'site');

	it('sums one project’s units and leaves other projects out', () => {
		expect(day.units.invocations).toEqual({ amount: 2_000, upper: 2_000, coverage: 'complete' });
		expect(day.units.cdnRequests.amount).toBe(900);
	});

	it('derives units per invocation', () => {
		expect(day.cpuMsPerInvocation).toBeCloseTo(180, 6);
		expect(day.originKbPerInvocation).toBeCloseTo(30, 6);
		expect(day.effectiveUsdPer1kInvocations).toBeCloseTo((0.0218 * 1000) / 2_000, 6);
	});

	it('reads a service with no record as zero, because nothing was omitted', () => {
		expect(day.units.buildMinutes).toEqual({ amount: 0, upper: 0, coverage: 'complete' });
	});

	it('reads the same from a JSON array', () => {
		expect(unitDay(readChargeExport(JSON.stringify(quietDay)), 'site').units).toEqual(day.units);
	});
});

describe('cost semantics', () => {
	it('reports usage paid by the plan credit apart from what was billed', () => {
		const day = unitDay(
			readChargeExport(JSON.stringify([charge('Fluid Active CPU', 0.5, 'hour', { billed: 0, effective: 0.064 })])),
			'site',
		);
		expect(day.billedCost).toBe(0);
		expect(day.effectiveCost).toBeCloseTo(0.064, 9);
		expect(day.creditCovered).toBeCloseTo(0.064, 9);
		expect(day.units.activeCpuHours.amount).toBe(0.5);
	});

	it('warns about corrections, other charge categories and mixed currencies', () => {
		const corrected = { ...charge('Fluid Active CPU', 0.1, 'hour', { billed: 0.01 }), ChargeClass: 'Correction' };
		const credit = { ...charge('Fluid Active CPU', null, 'hour', { billed: -0.01 }), ChargeCategory: 'Credit' };
		const euro = { ...charge('CDN Requests', 1, 'Requests', { billed: 0 }), BillingCurrency: 'EUR' };
		const { warnings } = unitDay(readChargeExport(JSON.stringify([corrected, credit, euro])), 'site');
		expect(warnings.join('\n')).toMatch(/correction/);
		expect(warnings.join('\n')).toMatch(/Credit/);
		expect(warnings.join('\n')).toMatch(/currency/);
	});

	it('does not add a quantity in an unexpected unit', () => {
		const day = unitDay(
			readChargeExport(JSON.stringify([charge('Fluid Active CPU', 30, 'minute', { billed: 0.06 })])),
			'site',
		);
		expect(day.units.activeCpuHours).toEqual({ amount: null, upper: null, coverage: 'unknown' });
		expect(day.cpuMsPerInvocation).toBeNull();
	});

	it('warns about a record outside the day it was read for', () => {
		const late = {
			...charge('CDN Requests', 1, 'Requests', { billed: 0 }),
			ChargePeriodEnd: '2026-12-11T08:00:00.000Z',
		};
		const text = sampled([late], [{ serviceName: 'CDN Requests', effectiveCost: 0, recordCount: 1 }]);
		expect(unitDay(readChargeExport(text), 'site').warnings.join('\n')).toMatch(/outside/);
	});
});

describe('a sampled export', () => {
	const held = [
		charge('Function Invocations', 2_000, 'Invocations', { billed: 0.0012 }),
		charge('Fluid Active CPU', 0.1, 'hour', { billed: 0.0128 }),
		charge('Fast Origin Transfer', 0.06, 'gigabyte', { billed: 0.0036 }),
		charge('CDN Requests', 900, 'Requests', { billed: 0 }),
	];
	const byService = [
		{ serviceName: 'Function Invocations', effectiveCost: 0.0012, recordCount: 1 },
		{ serviceName: 'Fluid Active CPU', effectiveCost: 0.0128, recordCount: 1 },
		{ serviceName: 'Fast Origin Transfer', effectiveCost: 0.0036 + 0.0006, recordCount: 3 },
		{ serviceName: 'CDN Requests', effectiveCost: 0, recordCount: 5 },
		{ serviceName: 'Deployment Storage', effectiveCost: 0.03, recordCount: 2 },
	];
	const day = unitDay(readChargeExport(sampled(held, byService)), 'site');

	it('bounds a priced service by the dollars the sample left out', () => {
		expect(day.units.originTransferGb.coverage).toBe('bounded');
		expect(day.units.originTransferGb.amount).toBeCloseTo(0.06, 9);
		expect(day.units.originTransferGb.upper).toBeCloseTo(0.07, 9);
	});

	it('gives a free service only a lower bound, never a total', () => {
		expect(day.units.cdnRequests).toEqual({ amount: 900, upper: null, coverage: 'unknown' });
	});

	it('refuses a ratio whose inputs are uncertain by more than the allowed spread', () => {
		expect(day.originKbPerInvocation).toBeNull();
		expect(day.cpuMsPerInvocation).toBeCloseTo(180, 6);
	});

	it('names a service the project may use that the sample does not show, and widens the cost', () => {
		expect(day.warnings.join('\n')).toMatch(/Deployment Storage/);
		expect(day.effectiveCostUpper).toBeCloseTo(day.effectiveCost + 0.0006 + 0.03, 9);
		expect(day.effectiveUsdPer1kInvocations).toBeNull();
	});

	it('reads a service missing from the sample as unknown, not zero', () => {
		expect(day.units.memoryGbHours).toEqual({ amount: null, upper: null, coverage: 'unknown' });
	});

	it('prints ranges, lower bounds and unknowns as such', () => {
		const table = unitTable([day]);
		expect(table).toContain('0.06–0.07');
		expect(table).toContain('≥900');
		expect(table).toContain('unknown');
	});
});
