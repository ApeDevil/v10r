import { describe, expect, it } from 'vitest';
import { onDemandSpend } from './spend-watchdog.ts';

const charge = (ServiceName: string, BilledCost: number | null) => ({
	ServiceName,
	BilledCost,
	BillingPeriodStart: '2026-11-25T08:00:00.000Z',
});

describe('onDemandSpend', () => {
	it('adds up what was billed beyond the plan fee', () => {
		const spent = onDemandSpend([
			charge('Pro', 0.667),
			charge('Fluid Active CPU', 16.867),
			charge('Fast Origin Transfer', 10.047),
			charge('CDN Requests', 0),
			charge('Build CPU Minutes', null),
		]);
		expect(spent).toBeCloseTo(26.914, 3);
	});

	it('is zero while usage stays inside the plan', () => {
		expect(onDemandSpend([charge('Pro', 0.667), charge('Function Invocations', 0)])).toBe(0);
	});
});
