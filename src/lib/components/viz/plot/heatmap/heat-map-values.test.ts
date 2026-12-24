import { describe, expect, it } from 'vitest';
import { hasValue, valueExtent } from './heat-map-values';

describe('heat map values', () => {
	it('a missing measurement is not a zero: it has no value and does not widen the color range', () => {
		expect([null, undefined, Number.NaN, 0].map(hasValue)).toEqual([false, false, false, true]);
		expect(
			valueExtent([
				[10, null],
				[20, 30],
			]),
		).toEqual([10, 30]);
	});

	it('reads the range of a grid larger than an argument list can hold', () => {
		const row = Array.from({ length: 1_000 }, (_, i) => i);
		expect(valueExtent(Array.from({ length: 300 }, () => row))).toEqual([0, 999]);
	});
});
