import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formatCurrency, formatDate, formatNumber, formatRelative, getFormattingLocale } from './formatting';

/** Intl separates with no-break spaces, whose kind changes between ICU releases. */
const plain = (text: string) => text.replace(/\s/gu, ' ');

afterEach(() => {
	vi.unstubAllGlobals();
	vi.useRealTimers();
});

describe('getFormattingLocale', () => {
	it("ignores the host's languages on a server, where Node reports them too", () => {
		vi.stubGlobal('navigator', { languages: ['de-CH', 'en-GB'] });
		expect(['en', 'de', 'ru'].map(getFormattingLocale)).toEqual(['en-US', 'de-DE', 'ru-RU']);
	});

	it("takes the reader's region in a browser, and only for the page's language", () => {
		vi.stubGlobal('document', {});
		vi.stubGlobal('navigator', { languages: ['fr-CA', 'de-CH'] });
		expect(['en', 'de'].map(getFormattingLocale)).toEqual(['en-US', 'de-CH']);
	});
});

describe('formatting', () => {
	it('separates by the rules of the language', () => {
		expect(formatNumber(1234567.5, 'en')).toBe('1,234,567.5');
		expect(formatNumber(1234567.5, 'de')).toBe('1.234.567,5');
		expect(plain(formatNumber(1234567.5, 'ru'))).toBe('1 234 567,5');
		expect(plain(formatCurrency(9.5, 'de', 'EUR'))).toBe('9,50 €');
	});

	it('dates one instant by the time zone it is given', () => {
		const instant = new Date('2026-03-01T23:30:00Z');
		const day = (timeZone: string) => formatDate(instant, 'en', { dateStyle: 'medium', timeZone });
		expect(day('UTC')).toBe('Mar 1, 2026');
		expect(day('Europe/Moscow')).toBe('Mar 2, 2026');
	});
});

describe('formatRelative', () => {
	const MINUTE = 60_000;

	beforeEach(() => {
		vi.useFakeTimers({ now: new Date('2026-03-01T12:00:00Z') });
	});

	it.each([
		[0, 'this minute'],
		[-59 * MINUTE, '59 minutes ago'],
		[-60 * MINUTE, '1 hour ago'],
		[-23 * 60 * MINUTE, '23 hours ago'],
		[-24 * 60 * MINUTE, 'yesterday'],
		[48 * 60 * MINUTE, 'in 2 days'],
	])('says %i ms as %s', (offset, text) => {
		expect(formatRelative(new Date(Date.now() + offset), 'en')).toBe(text);
	});

	it.each([
		[2, 'позавчера'],
		[3, '3 дня назад'],
		[5, '5 дней назад'],
		[21, '21 день назад'],
	])('inflects %i Russian days', (days, text) => {
		expect(plain(formatRelative(new Date(Date.now() - days * 24 * 60 * MINUTE), 'ru'))).toBe(text);
	});
});
