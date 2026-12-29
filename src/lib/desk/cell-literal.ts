/** How one language writes the numbers and days a person types. */
export interface WrittenForm {
	decimal: '.' | ',';
	/** The sign between thousands, a space for every kind of space. */
	group: string;
	/** The order of a day written with slashes. */
	dayOrder: 'dmy' | 'mdy' | 'ymd';
}

const NUMBER = /^([-\u2212]?)([\d., \u00A0\u202F'\u2019]+?)\s?(%?)$/;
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

/**
 * A number the way a sheet stores it (`-1234.50`, `12.5%`), or null for text. `1,50` is one in every language;
 * `1,500` only where `form` says what it means. `007`, `+49` and digits a number cannot hold are text.
 */
export function plainNumber(text: string, form?: WrittenForm): string | null {
	const trimmed = text.trim();
	if (JAVASCRIPT_EXPONENT.test(trimmed) && Number.isFinite(Number(trimmed))) return trimmed;
	const found = trimmed.match(NUMBER);
	const digits = found && plainDigits(found[2], form);
	if (!found || !digits || !/^(?:0|[1-9]\d*|(?=\.))(?:\.\d+)?$/.test(digits)) return null;
	const significant = digits.replace('.', '').replace(/^0+/, '').length;
	if (significant > EXACT_DIGITS && String(Number(digits)) !== digits) return null;
	return `${found[1] && '-'}${digits.startsWith('.') ? '0' : ''}${digits}${found[3]}`;
}

export function readNumber(text: string): number | null {
	const plain = plainNumber(text);
	if (plain === null) return null;
	return plain.endsWith('%') ? Number(`${plain.slice(0, -1)}e-2`) : Number(plain);
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** A day is stored as `2026-12-29`, whatever the language. */
export const isDay = (value: unknown): value is string =>
	typeof value === 'string' && DAY.test(value) && dayOf(Date.parse(value)) === value;

export const dayOf = (time: number) => (Number.isNaN(time) ? '' : new Date(time).toISOString().slice(0, 10));

/** A written day in its stored form, or null. A point always puts the day first. */
export function plainDay(text: string, form: WrittenForm): string | null {
	const [, first, separator, second, third] = text.trim().match(/^(\d{1,4})([./])(\d{1,2})\2(\d{1,4})$/) ?? [];
	if (!separator) return null;
	const order = separator === '.' ? 'dmy' : form.dayOrder;
	const written = [first, second, third];
	const part = (name: string) => written[order.indexOf(name)];
	if (part('y').length !== 4) return null;
	const day = `${part('y')}-${part('m').padStart(2, '0')}-${part('d').padStart(2, '0')}`;
	return isDay(day) ? day : null;
}
