import type { SheetChart } from './sheet-chart.ts';
import type { SpreadsheetCells } from './spreadsheet-cells.ts';

export const MAX_SHEET_COLUMNS = 26;

/** `text`: a cell is the characters in the file. `values`: numbers and formulas mean something. */
export type CellReading = 'values' | 'text';

/** `raw` is a cell's own text; empty clears the cell. */
export interface CellEdit {
	col: number;
	row: number;
	raw: string;
	/** How the cell looks from now on, in the words of `cell-look.ts`. Left out, it looks as before. */
	look?: string;
}

/** Rows or columns added before `at`, or removed from there on. */
export interface LineChange {
	kind: 'insert' | 'delete';
	axis: 'row' | 'column';
	at: number;
	count: number;
}

/** Widths in pixels by column, only where a person chose one. */
export type ColumnWidths = Readonly<Record<number, number>>;

export type GridChange =
	| { kind: 'cells'; edits: readonly CellEdit[] }
	| { kind: 'lines'; lines: LineChange }
	| { kind: 'width'; col: number; width: number | undefined }
	| { kind: 'first-row'; fixed: boolean }
	| { kind: 'chart'; chart: SheetChart | undefined };

/** One file as a grid: what it shows, how it changes, and the text that keeps everything else as it was. */
export interface GridDocument {
	readonly cells: SpreadsheetCells;
	readonly reading: CellReading;
	readonly columnWidths: ColumnWidths;
	/** The first row stays in sight while the others scroll. */
	readonly fixesFirstRow?: boolean;
	readonly chart?: SheetChart;
	with(change: GridChange): GridDocument;
	toText(): string;
}

export type GridProblem = 'too-large' | 'broken';
