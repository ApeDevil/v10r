import type { ForecastStatus } from './trend-history.ts';

export const TREND_HORIZONS = ['this-year', 'next-year', 'next-five-years', 'next-ten-years'] as const;
export type TrendHorizon = (typeof TREND_HORIZONS)[number];

export interface DateWindow {
	earliest: string;
	latest: string;
}

const YEARS_AHEAD: Record<TrendHorizon, readonly [first: number, last: number]> = {
	'this-year': [0, 0],
	'next-year': [1, 1],
	'next-five-years': [1, 5],
	'next-ten-years': [1, 10],
};

export function horizonWindow(horizon: TrendHorizon, today: string): DateWindow {
	const year = Number(today.slice(0, 4));
	const [first, last] = YEARS_AHEAD[horizon];
	return { earliest: `${year + first}-01-01`, latest: `${year + last}-12-31` };
}

export function overlaps(forecast: DateWindow, period: DateWindow): boolean {
	return forecast.earliest <= period.latest && forecast.latest >= period.earliest;
}

export function openingHorizon(forecasts: readonly DateWindow[], today: string): TrendHorizon {
	return (
		TREND_HORIZONS.find((horizon) => forecasts.some((it) => overlaps(it, horizonWindow(horizon, today)))) ??
		TREND_HORIZONS[0]
	);
}

/** Where a forecast's window lies inside a period, as shares of the period from 0 to 1. */
export function shareOfPeriod(forecast: DateWindow, period: DateWindow): { from: number; to: number } {
	const start = dayNumber(period.earliest);
	const days = dayNumber(period.latest) + 1 - start;
	const share = (day: number) => Math.min(1, Math.max(0, (day - start) / days));
	return { from: share(dayNumber(forecast.earliest)), to: share(dayNumber(forecast.latest) + 1) };
}

export function statusOn(status: ForecastStatus, firstDeadline: string, today: string): ForecastStatus {
	return status === 'pending' && today > firstDeadline ? 'unresolved' : status;
}

export function withinAWeek(date: string, today: string): boolean {
	const age = dayNumber(today) - dayNumber(date);
	return age >= 0 && age < 7;
}

/** The reader's own calendar day; never earlier than the newest edition, which a reader west of its author may see "tomorrow". */
export function readerDay(now: Date, newestEdition: string): string {
	const pad = (part: number) => String(part).padStart(2, '0');
	const day = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
	return day < newestEdition ? newestEdition : day;
}

function dayNumber(date: string): number {
	return Date.parse(`${date}T00:00:00Z`) / 86_400_000;
}
