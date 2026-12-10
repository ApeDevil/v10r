/**
 * How the /scalability page writes a number: three significant digits (the model's bands are far
 * wider than that), a headroom factor as "×0.065", a share as a percentage, money in the price
 * list's currency. Shared by the build and the browser; no words, so nothing to translate here.
 */
import { getFormattingLocale } from '#lib/i18n/formatting.ts';

const formats = new Map<string, Intl.NumberFormat>();

function format(locale: string, options: Intl.NumberFormatOptions): Intl.NumberFormat {
	const key = `${locale}|${JSON.stringify(options)}`;
	let found = formats.get(key);
	if (!found) {
		found = new Intl.NumberFormat(getFormattingLocale(locale), options);
		formats.set(key, found);
	}
	return found;
}

/** A plain figure: up to three significant digits, "∞" for a limit demand never reaches. */
export function figure(value: number, locale: string): string {
	if (!Number.isFinite(value)) return '∞';
	if (value === 0) return '0';
	return format(
		locale,
		Math.abs(value) >= 1000 ? { maximumFractionDigits: 0 } : { maximumSignificantDigits: 3 },
	).format(value);
}

export function factor(value: number, locale: string): string {
	return Number.isFinite(value) ? `×${figure(value, locale)}` : '∞';
}

export function share(value: number, locale: string): string {
	return format(locale, { style: 'percent', maximumSignificantDigits: 3 }).format(value);
}

export function money(value: number, locale: string, currency: string): string {
	return format(locale, { style: 'currency', currency, maximumFractionDigits: value < 10 ? 2 : 0 }).format(value);
}

/** "low–high" of a band, or the single figure when the band is a point. */
export function band(low: number, high: number, locale: string, write = figure): string {
	const a = write(low, locale);
	const b = write(high, locale);
	return a === b ? a : `${a}–${b}`;
}
