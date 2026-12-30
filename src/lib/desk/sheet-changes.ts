import { cellLabel, parseCellRef } from './formula.ts';
import { type CellEdit, type ColumnWidths, type GridDocument, MAX_SHEET_COLUMNS } from './grid-document.ts';
import { rawText } from './spreadsheet-cells.ts';

/** One cell that holds something else in two versions of a sheet, as each stores it. Empty text is an empty cell. */
export interface CellDifference extends CellEdit {
	label: string;
	before: string;
}

/** The cells in which `after` differs from `before`, row by row. */
export function changedCells(before: GridDocument, after: GridDocument): CellDifference[] {
	const [old, next] = [before.cells, after.cells];
	return [...new Set([...Object.keys(old), ...Object.keys(next)])]
		.flatMap((label) => {
			const at = parseCellRef(label);
			const [was, raw] = [old, next].map((cells) => (cells[label] ? rawText(cells[label]) : ''));
			return at && was !== raw ? [{ ...at, label: cellLabel(at.col, at.row), before: was, raw }] : [];
		})
		.sort((a, b) => a.row - b.row || a.col - b.col);
}

const COLUMNS = Array.from({ length: MAX_SHEET_COLUMNS }, (_, col) => col);

const changedWidths = (before: ColumnWidths, after: ColumnWidths) =>
	COLUMNS.filter((col) => before[col] !== after[col]).map((col) => ({ col, width: after[col] }));

/** `theirs` with what was changed from `base` to `mine`, or null where both changed the same cell to something else. */
export function withBothChanges(base: GridDocument, mine: GridDocument, theirs: GridDocument): GridDocument | null {
	const edits = changedCells(base, mine);
	const wanted = new Map(edits.map(({ label, raw }) => [label, raw]));
	const disagrees = changedCells(base, theirs).some(({ label, raw }) => (wanted.get(label) ?? raw) !== raw);
	if (disagrees) return null;
	return changedWidths(base.columnWidths, mine.columnWidths).reduce<GridDocument>(
		(merged, { col, width }) => merged.with({ kind: 'width', col, width }),
		theirs.with({ kind: 'cells', edits }),
	);
}
