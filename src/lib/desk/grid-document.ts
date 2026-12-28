import type { SpreadsheetCells } from './spreadsheet-cells.ts';

export const MAX_SHEET_COLUMNS = 26;

/** `text`: a cell is the characters in the file. `values`: numbers and formulas mean something. */
export type CellReading = 'values' | 'text';

/** One file as a grid: what it shows, how a cell changes, and the text that keeps everything else as it was. */
export interface GridDocument {
	readonly cells: SpreadsheetCells;
	readonly reading: CellReading;
	/** `raw` is what the person typed; empty clears the cell. */
	withCell(col: number, row: number, raw: string): GridDocument;
	toText(): string;
}

export type GridProblem = 'too-large' | 'broken';
