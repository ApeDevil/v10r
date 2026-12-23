import { describe, expect, it } from 'vitest';
import { breakEvenUnusedDecodedBytes, fitLine, predict } from './transfer-model.ts';

const coefficients = { evalMsPerDecodedKb: 0.01, fixedStartupMs: 10, gzipRatio: 0.25 };

describe('transfer model', () => {
	it('fits a straight line exactly', () => {
		expect(
			fitLine([
				{ x: 0, y: 1 },
				{ x: 2, y: 5 },
				{ x: 4, y: 9 },
			]),
		).toEqual({ slope: 2, intercept: 1 });
	});

	it('starts lazy no slower than eager and pays round trips on first use', () => {
		const p = predict(
			{ profile: 'N1', available: 10, used: 2, featureBytes: 50_000, sharedFraction: 0, contextSize: 5 },
			coefficients,
		);
		expect(p.lazyReadyMs).toBeLessThan(p.eagerReadyMs);
		expect(p.lazySessionWaitMs - p.lazyReadyMs).toBeGreaterThanOrEqual(2 * 150);
	});

	it('puts the break-even near one bandwidth-delay product of unused code', () => {
		const decoded = breakEvenUnusedDecodedBytes('N1', 1, { ...coefficients, evalMsPerDecodedKb: 0 });
		expect(decoded * coefficients.gzipRatio).toBeCloseTo(150 * 200, 0);
	});
});
