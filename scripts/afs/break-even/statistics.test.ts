import { describe, expect, it } from 'vitest';
import { rankVerdicts, spread } from './statistics.ts';

const rule = { relative: 0.05, absolute: 2 };

describe('rankVerdicts', () => {
	it('lets the best strategy win only when every rival is worse beyond noise and apart in quartiles', () => {
		const verdicts = rankVerdicts(
			{ eager: spread([100, 101, 102]), lazy: spread([50, 51, 52]), hybrid: spread([80, 81, 82]) },
			rule,
		);
		expect(verdicts).toEqual({ eager: 'loses', lazy: 'wins', hybrid: 'loses' });
	});

	it('calls a difference inside the noise floor inconclusive for both sides', () => {
		const verdicts = rankVerdicts({ eager: spread([100, 101, 102]), lazy: spread([98, 99, 100]) }, rule);
		expect(verdicts).toEqual({ eager: 'inconclusive', lazy: 'inconclusive' });
	});

	it('calls overlapping quartiles inconclusive even when medians are far apart', () => {
		const verdicts = rankVerdicts({ eager: spread([10, 100, 200, 300]), lazy: spread([5, 50, 150, 160]) }, rule);
		expect(verdicts.eager).toBe('inconclusive');
		expect(verdicts.lazy).toBe('inconclusive');
	});

	it('reports a strategy without trials as unknown', () => {
		expect(rankVerdicts({ eager: spread([1, 2, 3]), lazy: null }, rule).lazy).toBe('unknown');
	});
});
