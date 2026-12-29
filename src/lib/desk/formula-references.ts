import { cellLabel, MAX_SHEET_ROWS, parseCellRef } from './formula.ts';
import { LOST_CELL, rewrittenFormula } from './formula-syntax.ts';
import { type LineChange, MAX_SHEET_COLUMNS } from './grid-document.ts';

const REFERENCE = /^(\$?)([A-Za-z])(\$?)(\d+)$/;

/** The reference at another place, with its `$` signs, or what stands for a place outside the sheet. */
function movedReference(cell: string, move: (col: number, row: number) => { col: number; row: number } | null): string {
	const [, fixedColumn, column, fixedRow, row] = cell.match(REFERENCE) ?? [];
	const at = row && parseCellRef(`${column.toUpperCase()}${row}`);
	if (!at) return cell;
	const to = move(at.col, at.row);
	if (!to || to.col < 0 || to.row < 0) return LOST_CELL;
	const label = cellLabel(to.col, to.row);
	if (!parseCellRef(label)) return LOST_CELL;
	return to.col === at.col && to.row === at.row ? cell : `${fixedColumn}${label[0]}${fixedRow}${label.slice(1)}`;
}

/** A formula copied to a cell further on: what it reads moves along, except behind a `$`. */
export const copiedFormula = (formula: string, columns: number, rows: number) =>
	rewrittenFormula(formula, ({ kind, text }) => {
		if (kind !== 'cell') return text;
		const [, fixedColumn, , fixedRow] = text.match(REFERENCE) ?? [];
		return movedReference(text, (col, row) => ({
			col: fixedColumn ? col : col + columns,
			row: fixedRow ? row : row + rows,
		}));
	});

/** Where a row or column stands after lines were added or removed, or null if it is gone. */
export function movedLine(line: number, { kind, at, count }: LineChange): number | null {
	if (line < at) return line;
	if (kind === 'insert') return line + count;
	return line < at + count ? null : line - count;
}

/** The formula that reads the same cells after rows or columns were added or removed. A range shrinks with them. */
export const formulaAfterLines = (formula: string, change: LineChange) =>
	rewrittenFormula(formula, ({ kind, text }, at, tokens) => {
		if (kind !== 'cell') return text;
		const isColumn = change.axis === 'column';
		const starts = tokens[at + 1]?.text === ':' && tokens[at + 2]?.kind === 'cell';
		const ends = tokens[at - 1]?.text === ':' && tokens[at - 2]?.kind === 'cell';
		const lineOf = (cell: string) => {
			const ref = parseCellRef(cell.replaceAll('$', '').toUpperCase());
			return ref && (isColumn ? ref.col : ref.row);
		};
		const own = lineOf(text);
		const other = starts ? lineOf(tokens[at + 2].text) : ends ? lineOf(tokens[at - 2].text) : null;
		const isFirst = other !== null && own !== null && (own < other || (own === other && starts));

		return movedReference(text, (col, row) => {
			const line = isColumn ? col : row;
			let to = movedLine(line, change);
			if (to === null && other !== null && movedRangeSurvives(line, other, change))
				to = isFirst ? change.at : change.at - 1;
			if (to === null) return null;
			if (other !== null) to = Math.min(to, (isColumn ? MAX_SHEET_COLUMNS : MAX_SHEET_ROWS) - 1);
			return isColumn ? { col: to, row } : { col, row: to };
		});
	});

const movedRangeSurvives = (one: number, other: number, change: LineChange) =>
	Math.min(one, other) < change.at || Math.max(one, other) >= change.at + change.count;
