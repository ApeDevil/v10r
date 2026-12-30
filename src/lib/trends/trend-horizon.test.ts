import { describe, expect, it } from 'vitest';
import {
	horizonWindow,
	openingHorizon,
	overlaps,
	readerDay,
	shareOfPeriod,
	statusOn,
	TREND_HORIZONS,
	withinAWeek,
} from './trend-horizon.ts';

const windows = (today: string) =>
	Object.fromEntries(
		TREND_HORIZONS.map((horizon) => {
			const { earliest, latest } = horizonWindow(horizon, today);
			return [horizon, `${earliest} ${latest}`];
		}),
	);

describe('trend horizons', () => {
	it('are whole calendar years', () => {
		expect(windows('2026-12-31')).toEqual({
			'this-year': '2026-01-01 2026-12-31',
			'next-year': '2027-01-01 2027-12-31',
			'next-five-years': '2027-01-01 2031-12-31',
			'next-ten-years': '2027-01-01 2036-12-31',
		});
	});

	it('all move on together on the first of January', () => {
		expect(windows('2027-01-01')).toEqual({
			'this-year': '2027-01-01 2027-12-31',
			'next-year': '2028-01-01 2028-12-31',
			'next-five-years': '2028-01-01 2032-12-31',
			'next-ten-years': '2028-01-01 2037-12-31',
		});
	});

	it('open on the nearest period that has a forecast, across the new year', () => {
		const forecasts = [{ earliest: '2027-01-01', latest: '2027-12-31' }];
		expect(openingHorizon(forecasts, '2026-12-31')).toBe('next-year');
		expect(openingHorizon(forecasts, '2027-01-01')).toBe('this-year');
		expect(openingHorizon([], '2027-01-01')).toBe('this-year');
	});

	it('list a forecast in every period its window touches, by the day', () => {
		const period = horizonWindow('next-year', '2026-06-01');
		expect(overlaps({ earliest: '2025-01-01', latest: '2027-01-01' }, period)).toBe(true);
		expect(overlaps({ earliest: '2027-12-31', latest: '2040-01-01' }, period)).toBe(true);
		expect(overlaps({ earliest: '2025-01-01', latest: '2026-12-31' }, period)).toBe(false);
		expect(overlaps({ earliest: '2028-01-01', latest: '2028-01-01' }, period)).toBe(false);
	});

	it('draw a window as its share of the period and cut it at the edges', () => {
		const period = horizonWindow('next-year', '2026-06-01');
		expect(shareOfPeriod(period, period)).toEqual({ from: 0, to: 1 });
		expect(shareOfPeriod({ earliest: '2020-01-01', latest: '2060-12-31' }, period)).toEqual({ from: 0, to: 1 });
		const half = shareOfPeriod({ earliest: '2027-07-02', latest: '2027-12-31' }, period);
		expect(half.from).toBeCloseTo(0.5, 1);
		expect(half.to).toBe(1);
	});
});

describe('the reader’s day', () => {
	it('is the local calendar day at both ends of the year', () => {
		expect(readerDay(new Date(2026, 11, 31, 23, 59), '2026-12-30')).toBe('2026-12-31');
		expect(readerDay(new Date(2027, 0, 1, 0, 0), '2026-12-30')).toBe('2027-01-01');
	});

	it('is never before the newest edition', () => {
		expect(readerDay(new Date(2026, 11, 29, 20, 0), '2026-12-30')).toBe('2026-12-30');
	});

	it('counts a week as seven days, across the new year', () => {
		expect(withinAWeek('2026-12-30', '2026-12-30')).toBe(true);
		expect(withinAWeek('2026-12-30', '2027-01-05')).toBe(true);
		expect(withinAWeek('2026-12-30', '2027-01-06')).toBe(false);
		expect(withinAWeek('2026-12-30', '2026-12-29')).toBe(false);
	});

	it('calls a pending forecast unresolved the day after its first deadline, and leaves a settled one alone', () => {
		expect(statusOn('pending', '2027-12-31', '2027-12-31')).toBe('pending');
		expect(statusOn('pending', '2027-12-31', '2028-01-01')).toBe('unresolved');
		expect(statusOn('as-predicted', '2027-12-31', '2028-01-01')).toBe('as-predicted');
	});
});
