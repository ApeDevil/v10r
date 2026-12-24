/**
 * Intl wrappers that take the locale explicitly: call sites pass `page.data.locale`.
 *
 * The browser prefers the reader's own region, already at hydration, so a date or number can
 * change there once. Text that must equal the server's passes a full tag (`'de-CH'`) to `Intl`.
 */

const LOCALE_DEFAULTS: Record<string, string> = {
	en: 'en-US',
	de: 'de-DE',
	ru: 'ru-RU',
};

/**
 * `de` → the reader's `de-CH` in a browser, the default region on a server. The test is `document`,
 * not `navigator`: Node has `navigator.languages` too, and there it names the host's locale.
 */
export function getFormattingLocale(locale: string): string {
	if (typeof document !== 'undefined') {
		const preferred = navigator.languages.find((l) => l.startsWith(locale));
		if (preferred) return preferred;
	}
	return LOCALE_DEFAULTS[locale] ?? locale;
}

export function formatDate(
	date: Date,
	locale: string,
	options: Intl.DateTimeFormatOptions = { dateStyle: 'medium' },
): string {
	return new Intl.DateTimeFormat(getFormattingLocale(locale), options).format(date);
}

export function formatNumber(value: number, locale: string, options: Intl.NumberFormatOptions = {}): string {
	return new Intl.NumberFormat(getFormattingLocale(locale), options).format(value);
}

export function formatCurrency(value: number, locale: string, currency = 'USD'): string {
	return new Intl.NumberFormat(getFormattingLocale(locale), {
		style: 'currency',
		currency,
	}).format(value);
}

export function formatPercent(value: number, locale: string): string {
	return new Intl.NumberFormat(getFormattingLocale(locale), {
		style: 'percent',
		minimumFractionDigits: 0,
		maximumFractionDigits: 1,
	}).format(value);
}

export function formatRelative(date: Date, locale: string): string {
	const rtf = new Intl.RelativeTimeFormat(getFormattingLocale(locale), { numeric: 'auto' });

	const diffMs = date.getTime() - Date.now();
	const diffMins = Math.round(diffMs / (1000 * 60));
	const diffHours = Math.round(diffMs / (1000 * 60 * 60));
	const diffDays = Math.round(diffMs / (1000 * 60 * 60 * 24));

	if (Math.abs(diffMins) < 60) {
		return rtf.format(diffMins, 'minute');
	}
	if (Math.abs(diffHours) < 24) {
		return rtf.format(diffHours, 'hour');
	}
	return rtf.format(diffDays, 'day');
}
