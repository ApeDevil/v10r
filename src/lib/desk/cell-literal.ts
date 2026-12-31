/** How one language writes the numbers and days a person types. */
export interface WrittenForm {
	decimal: '.' | ',';
	/** The sign between thousands, a space for every kind of space. */
	group: string;
	/** The order of a day written with slashes. */
	dayOrder: 'dmy' | 'mdy' | 'ymd';
}

const MINUS = '[-\\u2212]';
const DIGITS = "[\\d., \\u00A0\\u202F'\\u2019]+?";
/** A sign such as `€`, or what people write in its place. */
const CURRENCY = '\\p{Sc}|EUR|USD|GBP|CHF|JPY|RUB|UAH|PLN|CZK|SEK|NOK|DKK|руб\\.?|zł|Kč|kr|Fr\\.';
const NUMBER = new RegExp(`^(${MINUS}?)(${DIGITS})\\s?(%?)$`, 'u');
const AMOUNT_BEHIND_SIGN = new RegExp(`^([+]|${MINUS})?((?:${CURRENCY})\\s?)(${MINUS}?)(${DIGITS})$`, 'iu');
const AMOUNT_BEFORE_SIGN = new RegExp(`^([+]|${MINUS})?(${DIGITS})(\\s?(?:${CURRENCY}))$`, 'iu');
const JAVASCRIPT_EXPONENT = /^-?\d(?:\.\d+)?e[+-]\d+$/;
const EXACT_DIGITS = 15;
const SPACES = /[\u00A0\u202F]/g;

const inThousands = (parts: readonly string[]) =>
	/^[1-9]\d{0,2}$/.test(parts[0]) && parts.slice(1).every((part) => /^\d{3}$/.test(part));

/** Digits with a point for the decimals, or null where the text could mean two numbers or none. */
function plainDigits(written: string, form?: WrittenForm): string | null {
	const spaced = written.replace(SPACES, ' ').replaceAll('\u2019', "'");
	const spacer = spaced.match(/[ ']/)?.[0];
	if (spacer) {
		const [whole, ...rest] = spaced.split(/[.,]/);
		if (spacer !== form?.group || rest.length > 1 || !inThousands(whole.split(spacer))) return null;
		return [whole.replaceAll(spacer, ''), ...rest].join('.');
	}
	const last = Math.max(spaced.lastIndexOf('.'), spaced.lastIndexOf(','));
	if (last < 0) return spaced;
	const separator = spaced[last];
	const other = separator === '.' ? ',' : '.';
	const parts = spaced.split(separator);
	const [whole, decimals] = [spaced.slice(0, last), spaced.slice(last + 1)];
	if (whole.includes(other)) {
		return parts.length === 2 && inThousands(whole.split(other)) ? `${whole.replaceAll(other, '')}.${decimals}` : null;
	}
	if (parts.length > 2) return inThousands(parts) ? parts.join('') : null;
	if (inThousands(parts)) {
		if (separator === form?.group) return parts.join('');
		if (!form && separator === ',') return null;
	}
	return `${whole}.${decimals}`;
}

/** A written number in parts, its digits with a point for the decimals. */
export interface WrittenNumber {
	minus: '-' | '';
	/** A currency sign in front of the digits, with the space between them. */
	before: string;
	digits: string;
	/** `%`, or a currency sign behind the digits. */
	after: string;
}

const minusOf = (sign?: string) => (sign && sign !== '+' ? '-' : '');
const spaced = (currency: string) => currency.replace(/\s/g, ' ');

function writtenParts(text: string): WrittenNumber | null {
	const number = text.match(NUMBER);
	if (number) return { minus: number[1] ? '-' : '', before: '', digits: number[2], after: number[3] };
	const behind = text.match(AMOUNT_BEHIND_SIGN);
	if (behind) {
		const [, first, before, second, digits] = behind;
		if (first && second) return null;
		return { minus: minusOf(first || second), before: spaced(before), digits: digits.trimEnd(), after: '' };
	}
	const [, sign, digits, after] = text.match(AMOUNT_BEFORE_SIGN) ?? [];
	return digits ? { minus: minusOf(sign), before: '', digits: digits.trimEnd(), after: spaced(after) } : null;
}

/**
 * A number the way a sheet stores it (`-1234.50`, `12.5%`, `12.50 €`) in its parts, or null for text. `1,50` is one in
 * every language; `1,500` only where `form` says what it means. `007`, `+49` and digits a number cannot hold are text.
 */
export function numberParts(text: string, form?: WrittenForm): WrittenNumber | null {
	const parts = writtenParts(text.trim());
	const digits = parts && plainDigits(parts.digits, form);
	if (!digits || !/^(?:0|[1-9]\d*|(?=\.))(?:\.\d+)?$/.test(digits)) return null;
	const significant = digits.replace('.', '').replace(/^0+/, '').length;
	if (significant > EXACT_DIGITS && String(Number(digits)) !== digits) return null;
	return { ...parts, digits: `${digits.startsWith('.') ? '0' : ''}${digits}` };
}

/** The parts of `numberParts` as one text. */
export function plainNumber(text: string, form?: WrittenForm): string | null {
	const trimmed = text.trim();
	if (JAVASCRIPT_EXPONENT.test(trimmed) && Number.isFinite(Number(trimmed))) return trimmed;
	const parts = numberParts(trimmed, form);
	return parts && `${parts.minus}${parts.before}${parts.digits}${parts.after}`;
}

export function readNumber(text: string): number | null {
	const parts = numberParts(text);
	if (parts) return Number(`${parts.minus}${parts.digits}${parts.after === '%' ? 'e-2' : ''}`);
	const plain = plainNumber(text);
	return plain === null ? null : Number(plain);
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** A day is stored as `2026-12-29`, whatever the language. */
export const isDay = (value: unknown): value is string =>
	typeof value === 'string' && DAY.test(value) && dayOf(Date.parse(value)) === value;

export const dayOf = (time: number) => (Number.isNaN(time) ? '' : new Date(time).toISOString().slice(0, 10));

/** From here on two digits mean a year of the last century, as people write a date of birth. */
const FIRST_YEAR_OF_LAST_CENTURY = 50;

const fullYear = (year: string) => {
	if (year.length === 4) return year;
	return year.length === 2 && `${Number(year) < FIRST_YEAR_OF_LAST_CENTURY ? '20' : '19'}${year}`;
};

/** A written day in its stored form, or null. A point puts the day first, four digits at the start the year. */
export function plainDay(text: string, form: WrittenForm): string | null {
	const [, first, separator, second, third] = text.trim().match(/^(\d{1,4})([./])(\d{1,2})\2(\d{1,4})$/) ?? [];
	if (!separator) return null;
	const order = first.length === 4 ? 'ymd' : separator === '.' ? 'dmy' : form.dayOrder;
	const written = [first, second, third];
	const part = (name: string) => written[order.indexOf(name)];
	const year = fullYear(part('y'));
	if (!year) return null;
	const day = `${year}-${part('m').padStart(2, '0')}-${part('d').padStart(2, '0')}`;
	return isDay(day) ? day : null;
}
