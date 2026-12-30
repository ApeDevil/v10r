import { cellLabel, parseCellRef } from './formula.ts';
import {
	type CellEdit,
	type ColumnWidths,
	type GridChange,
	type GridDocument,
	MAX_SHEET_COLUMNS,
} from './grid-document.ts';
import type { NamedSheet } from './sheet-file.ts';
import { rawText } from './spreadsheet-cells.ts';

/** One cell that holds something else in two versions of a sheet, as each stores it. Empty text is an empty cell. */
export interface CellDifference extends CellEdit {
	label: string;
	before: string;
	/** How it looked and looks, in words. */
	looks: { before: string; after: string };
}

/** The cells in which `after` differs from `before`, row by row. */
export function changedCells(
	before: Pick<GridDocument, 'cells'>,
	after: Pick<GridDocument, 'cells'>,
): CellDifference[] {
	const [old, next] = [before.cells, after.cells];
	return [...new Set([...Object.keys(old), ...Object.keys(next)])]
		.flatMap((label) => {
			const at = parseCellRef(label);
			const [was, raw] = [old, next].map((cells) => (cells[label] ? rawText(cells[label]) : ''));
			const [lookBefore, look] = [old[label]?.t ?? '', next[label]?.t ?? ''];
			if (!at || (was === raw && (lookBefore === look || raw === ''))) return [];
			const looks = { before: lookBefore, after: look };
			return [{ ...at, label: cellLabel(at.col, at.row), before: was, raw, look, looks }];
		})
		.sort((a, b) => a.row - b.row || a.col - b.col);
}

const COLUMNS = Array.from({ length: MAX_SHEET_COLUMNS }, (_, col) => col);

const changedWidths = (before: ColumnWidths, after: ColumnWidths) =>
	COLUMNS.filter((col) => before[col] !== after[col]).map((col) => ({ col, width: after[col] }));

/** `theirs` with what was changed from `base` to `mine`, or null where both changed the same cell to something else. */
export function withBothChanges(base: GridDocument, mine: GridDocument, theirs: GridDocument): GridDocument | null {
	const edits = changedCells(base, mine);
	const wanted = new Map(edits.map((edit) => [edit.label, edit]));
	const disagrees = changedCells(base, theirs).some(({ label, raw, look }) => {
		const other = wanted.get(label);
		return other && (other.raw !== raw || other.look !== look);
	});
	const [chartWas, myChart, theirChart] = [base, mine, theirs].map(({ chart }) => JSON.stringify(chart));
	const drawsBoth = chartWas !== myChart && chartWas !== theirChart && myChart !== theirChart;
	if (disagrees || drawsBoth) return null;
	const page: GridChange[] = [];
	if (!base.fixesFirstRow !== !mine.fixesFirstRow) page.push({ kind: 'first-row', fixed: !base.fixesFirstRow });
	if (chartWas !== myChart) page.push({ kind: 'chart', chart: mine.chart });
	const wide = changedWidths(base.columnWidths, mine.columnWidths).reduce<GridDocument>(
		(merged, { col, width }) => merged.with({ kind: 'width', col, width }),
		theirs.with({ kind: 'cells', edits }),
	);
	return page.reduce((merged, change) => merged.with(change), wide);
}

/** The same for all sheets of a file, or null where one was added, named, moved or deleted as well. */
export function sheetsWithBothChanges(
	base: readonly NamedSheet[],
	mine: readonly NamedSheet[],
	theirs: readonly NamedSheet[],
): NamedSheet[] | null {
	const names = (sheets: readonly NamedSheet[]) => JSON.stringify(sheets.map(({ name }) => name));
	if (names(base) !== names(mine) || names(base) !== names(theirs)) return null;
	const merged = base.flatMap(({ name, grid }, at) => {
		const both = withBothChanges(grid, mine[at].grid, theirs[at].grid);
		return both ? [{ name, grid: both }] : [];
	});
	return merged.length === base.length ? merged : null;
}
