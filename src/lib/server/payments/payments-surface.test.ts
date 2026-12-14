import { describe, expect, it } from 'vitest';
import { resolvePaymentsSurface } from './payments-surface';

describe('payments surface', () => {
	it('stays closed unless the switch names the simulator', () => {
		for (const value of [undefined, '', 'off', 'live', 'sandbox', 'Simulator', 'true']) {
			expect(resolvePaymentsSurface({ PAYMENTS_SURFACE: value })).toEqual({ open: false, reason: 'switched_off' });
		}
		expect(resolvePaymentsSurface({ PAYMENTS_SURFACE: ' simulator ' })).toEqual({ open: true, provider: 'simulator' });
	});

	it('stays closed on any Vercel deployment, whatever the switch says', () => {
		const hosted = [
			{ VERCEL: '1' },
			{ VERCEL_ENV: 'production' },
			{ VERCEL_ENV: 'Preview' },
			{ VERCEL: '1', VERCEL_ENV: 'development' },
		];
		for (const environment of hosted) {
			expect(resolvePaymentsSurface({ PAYMENTS_SURFACE: 'simulator', ...environment })).toEqual({
				open: false,
				reason: 'hosted_environment',
			});
		}
	});
});
