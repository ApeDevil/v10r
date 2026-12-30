import type { CellValue } from './formula.ts';
import { copiedFormula } from './formula-references.ts';
import { formulaTokens } from './formula-syntax.ts';
import type { CellEdit } from './grid-document.ts';

/** What sorting needs to know of a cell. */
export interface SortableCell {
	raw: string;
	value: CellValue;
	look: string;
}

export interface SortRequest {
	top: number;
	bottom: number;
	lastColumn: number;
	by: number;
	descending: boolean;
	cellAt: (col: number, row: number) => SortableCell | undefined;
	compareText: (a: string, b: string) => number;
}

/** Numbers before words. */
function compared(a: string | number, b: string | number, compareText: SortRequest['compareText']): number {
	if (typeof a === 'number' && typeof b === 'number') return a - b;
	if (typeof a === 'string' && typeof b === 'string') return compareText(a, b);
	return typeof a === 'number' ? -1 : 1;
}

/** Every row in its new place. Rows with an empty cell in the column come last, also from Z to A. */
export function sortedRows(request: SortRequest): CellEdit[] {
	const { top, bottom, lastColumn, by, descending, cellAt, compareText } = request;
	const rows = Array.from({ length: bottom - top + 1 }, (_, at) => top + at);
	const amountIn = (row: number) => cellAt(by, row)?.value ?? null;
	const order = rows.toSorted((a, b) => {
		const [first, second] = [amountIn(a), amountIn(b)];
		if (first === null || second === null) return Number(first === null) - Number(second === null);
		return compared(first, second, compareText) * (descending ? -1 : 1);
	});
	return order.flatMap((from, at) =>
		Array.from({ length: lastColumn + 1 }, (_, col) => {
			const { raw = '', look = '' } = cellAt(col, from) ?? {};
			const row = top + at;
			return { col, row, raw: raw.startsWith('=') ? copiedFormula(raw, 0, row - from) : raw, look };
		}),
	);
}

/** A row that adds up others: it reads a range, so it does not belong to what it sums. */
export const readsRange = (raw: string) =>
	raw.startsWith('=') &&
	(formulaTokens(raw.slice(1)) ?? []).some(({ text }, at, tokens) => text === ':' && tokens[at + 1]?.kind === 'cell');
