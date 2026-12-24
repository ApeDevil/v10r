import { describe, expect, it } from 'vitest';
import { tickValues, zeroBasedDomain } from './simple-chart';

describe('simple chart axis', () => {
	it('always contains zero, so a bar is as long as its value', () => {
		expect(zeroBasedDomain([100, 101])).toEqual([0, 101]);
		expect(zeroBasedDomain([4, -2])).toEqual([-2, 4]);
		expect(zeroBasedDomain([-3])).toEqual([-3, 0]);
	});

	it('stays drawable with no data or only zeros', () => {
		expect(zeroBasedDomain([])).toEqual([0, 1]);
		expect(zeroBasedDomain([0, 0])).toEqual([0, 1]);
	});

	it('labels every grid line with the value it stands for, small ranges included', () => {
		expect(tickValues([0, 1], 5)).toEqual([1, 0.8, 0.6, 0.4, 0.2, 0]);
		expect(tickValues([-2, 4], 3)).toEqual([4, 2, 0, -2]);
	});
});
