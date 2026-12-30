import { cellLabel } from './formula.ts';

export interface CellPlace {
	col: number;
	row: number;
}

/** A reference that was put into a formula by pointing at cells. The next cell pointed at takes its place. */
export interface PointedReference {
	from: CellPlace;
	to: CellPlace;
	start: number;
	end: number;
}

const BEFORE_A_REFERENCE = /[=(,;:+\-*/^&<>]\s*$/;

/** True where a cell can go into the formula being written: behind a sign, a bracket or a separator, outside quotes. */
export function takesReference(formula: string, at: number): boolean {
	const before = formula.slice(0, at);
	const isInQuotes = before.split('"').length % 2 === 0;
	return before.startsWith('=') && !isInQuotes && BEFORE_A_REFERENCE.test(before);
}

/** `B2` for one cell, `A1:B2` for several, whichever corner was first. */
export function rangeLabel(from: CellPlace, to: CellPlace): string {
	const first = cellLabel(Math.min(from.col, to.col), Math.min(from.row, to.row));
	const last = cellLabel(Math.max(from.col, to.col), Math.max(from.row, to.row));
	return first === last ? first : `${first}:${last}`;
}
