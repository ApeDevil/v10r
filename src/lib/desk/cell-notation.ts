import { isDay, numberParts, plainDay, plainNumber, type WrittenForm } from './cell-literal.ts';
import { readLook } from './cell-look.ts';
import type { CellValue } from './formula.ts';
import { formulaNames } from './formula-names.ts';
import { closedFormula, rewrittenFormula } from './formula-syntax.ts';

/** How a sheet talks with one person: their numbers, days and formulas, to and from the stored form. */
export interface CellNotation {
	/** The stored form of what they typed. */
	read(typed: string): string;
	/** A cell's stored text the way they would type it. */
	write(raw: string): string;
	/** What a cell shows, `look` being the words that say how. */
	show(raw: string, value: CellValue, look?: string): string;
	/** A value for another program: every digit, no sign between thousands. */
	copy(raw: string, value: CellValue): string;
	number(value: number, decimals?: number): string;
	/** What they call a function. */
	functionName(name: string): string;
	/** The order of two words. */
	compareText(a: string, b: string): number;
}

const A_NUMBER = 1_234_567.8;
const A_DAY = Date.UTC(2001, 1, 3);
const MOST_DECIMALS = 6;
const LARGEST_WRITTEN_OUT = 1e15;

const decimalsOf = (digits: string) => digits.split('.')[1]?.length ?? 0;

export function cellNotation(locale: string): CellNotation {
	const latin = { numberingSystem: 'latn' } as const;
	const parts = new Intl.NumberFormat(locale, latin).formatToParts(A_NUMBER);
	const part = (type: string) => parts.find((found) => found.type === type)?.value ?? '';
	const day = new Intl.DateTimeFormat(locale, {
		...latin,
		calendar: 'gregory',
		year: 'numeric',
		month: '2-digit',
		day: '2-digit',
		timeZone: 'UTC',
	});
	/** With the month as a word: `05/12/2026` is another day in Boston than in Berlin. */
	const shownDay = new Intl.DateTimeFormat(locale, {
		...latin,
		calendar: 'gregory',
		year: 'numeric',
		month: 'short',
		day: 'numeric',
		timeZone: 'UTC',
	});
	const dayOrder = day
		.formatToParts(A_DAY)
		.flatMap(({ type }) => (type === 'day' || type === 'month' || type === 'year' ? type[0] : []))
		.join('');
	const form: WrittenForm = {
		decimal: part('decimal') === ',' ? ',' : '.',
		group: part('group').replace(/\s/, ' ').replace('\u2019', "'"),
		dayOrder: dayOrder === 'mdy' || dayOrder === 'ymd' ? dayOrder : 'dmy',
	};
	const separator = form.decimal === ',' ? ';' : ',';
	const collator = new Intl.Collator(locale, { numeric: true });

	const formats = new Map<string, Intl.NumberFormat>();
	function format(value: number, options: Intl.NumberFormatOptions) {
		const name = JSON.stringify(options);
		const known = formats.get(name) ?? new Intl.NumberFormat(locale, { ...latin, ...options });
		formats.set(name, known);
		return known.format(value);
	}

	function number(value: number, decimals?: number) {
		if (decimals !== undefined) {
			const shown = Math.min(decimals, 20);
			return format(value, { minimumFractionDigits: shown, maximumFractionDigits: shown });
		}
		const size = Math.abs(value);
		const tooSmall = size > 0 && size < 10 ** -MOST_DECIMALS;
		return format(
			value,
			tooSmall || size >= LARGEST_WRITTEN_OUT
				? { notation: 'scientific', maximumFractionDigits: 3 }
				: { maximumFractionDigits: MOST_DECIMALS },
		);
	}

	const names = formulaNames(locale);
	const written = (digits: string) => digits.replace('.', form.decimal);

	function writtenNumber(raw: string): string | null {
		const parts = numberParts(raw);
		if (parts) return `${parts.minus}${parts.before}${written(parts.digits)}${parts.after}`;
		const plain = plainNumber(raw);
		return plain && written(plain);
	}

	function lookingLike(value: number, words: string) {
		const { unit, decimals } = readLook(words);
		if (unit === null && decimals === null) return null;
		const shown = decimals ?? (unit === '%' ? undefined : 2);
		return format(value, {
			...(unit && (unit === '%' ? { style: 'percent' } : { style: 'currency', currency: unit })),
			minimumFractionDigits: shown,
			maximumFractionDigits: shown ?? 2,
		});
	}

	return {
		number,
		compareText: collator.compare,
		functionName: names.own,
		read(typed) {
			if (!typed.startsWith('=')) return plainNumber(typed, form) ?? plainDay(typed, form) ?? typed;
			const decimalComma = form.decimal === ',';
			return rewrittenFormula(
				closedFormula(typed, decimalComma),
				(token) => {
					if (token.kind === 'number') return token.text.replace(',', '.');
					if (token.kind === 'mark' && token.text === ';') return ',';
					if (token.kind !== 'name') return token.text;
					return names.stored(token.text);
				},
				decimalComma,
			);
		},
		write(raw) {
			if (raw.startsWith('=')) {
				return rewrittenFormula(raw, (token) => {
					if (token.kind === 'number') return written(token.text);
					if (token.kind === 'mark' && token.text === ',') return separator;
					return token.kind === 'name' ? names.own(token.text) : token.text;
				});
			}
			if (isDay(raw)) return day.format(Date.parse(raw));
			return writtenNumber(raw) ?? raw;
		},
		show(raw, value, look = '') {
			if (value === null) return '';
			if (typeof value === 'string') return isDay(value) ? shownDay.format(Date.parse(value)) : value;
			const chosen = look && lookingLike(value, look);
			if (chosen) return chosen;
			const parts = raw.startsWith('=') ? null : numberParts(raw);
			if (!parts) return number(value);
			const { minus, before, digits, after } = parts;
			return `${minus}${before}${number(Number(digits), decimalsOf(digits))}${after}`;
		},
		copy(raw, value) {
			if (typeof value === 'string' && isDay(value)) return day.format(Date.parse(value));
			if (typeof value !== 'number') return value ?? '';
			return (raw.startsWith('=') ? null : writtenNumber(raw)) ?? written(String(value));
		},
	};
}
