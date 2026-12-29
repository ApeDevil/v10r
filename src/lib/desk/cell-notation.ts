import { isDay, plainDay, plainNumber, type WrittenForm } from './cell-literal.ts';
import type { CellValue } from './formula.ts';
import { closedFormula, rewrittenFormula } from './formula-syntax.ts';

/** How a sheet talks with one person: their numbers, days and formulas, to and from the stored form. */
export interface CellNotation {
	/** The stored form of what they typed. */
	read(typed: string): string;
	/** A cell's stored text the way they would type it. */
	write(raw: string): string;
	/** What a cell shows. */
	show(raw: string, value: CellValue): string;
	/** A value for another program: every digit, no sign between thousands. */
	copy(raw: string, value: CellValue): string;
	number(value: number, decimals?: number): string;
}

const A_NUMBER = 1_234_567.8;
const A_DAY = Date.UTC(2001, 1, 3);
const MOST_DECIMALS = 6;
const LARGEST_WRITTEN_OUT = 1e15;

const decimalsOf = (plain: string) => plain.replace('%', '').split('.')[1]?.length ?? 0;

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

	const written = (plain: string) => plain.replace('.', form.decimal);

	function show(raw: string, value: CellValue) {
		if (value === null) return '';
		if (typeof value === 'string') return isDay(value) ? day.format(Date.parse(value)) : value;
		const plain = raw.startsWith('=') ? null : plainNumber(raw);
		if (!plain || plain.includes('e')) return number(value);
		if (!plain.endsWith('%')) return number(value, decimalsOf(plain));
		return `${number(Number(plain.slice(0, -1)), decimalsOf(plain))}%`;
	}

	return {
		number,
		read(typed) {
			if (!typed.startsWith('=')) return plainNumber(typed, form) ?? plainDay(typed, form) ?? typed;
			const decimalComma = form.decimal === ',';
			return rewrittenFormula(
				closedFormula(typed, decimalComma),
				({ kind, text }) => (kind === 'number' ? text.replace(',', '.') : kind === 'mark' && text === ';' ? ',' : text),
				decimalComma,
			);
		},
		write(raw) {
			if (raw.startsWith('=')) {
				return rewrittenFormula(raw, ({ kind, text }) =>
					kind === 'number' ? written(text) : kind === 'mark' && text === ',' ? separator : text,
				);
			}
			if (isDay(raw)) return day.format(Date.parse(raw));
			const plain = plainNumber(raw);
			return plain === null ? raw : written(plain);
		},
		show,
		copy(raw, value) {
			if (typeof value !== 'number') return show(raw, value);
			return written((raw.startsWith('=') ? null : plainNumber(raw)) ?? String(value));
		},
	};
}
