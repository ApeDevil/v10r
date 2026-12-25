import { cellLabel, createGridResolver, parseCellRef } from '#lib/desk/formula.ts';
import { persistedCell, rawText, type SpreadsheetCells } from '#lib/desk/spreadsheet-cells.ts';

/** What the author typed, by cell address. */
export type Texts = Record<string, string>;

export interface StoredSheet {
	cells: SpreadsheetCells;
	version: number;
}

/** `cells` replaces the sheet; `changed` alters the named cells and removes those that are `null`. */
export type SheetSave = { version: number } & (
	| { cells: SpreadsheetCells }
	| { changed: Record<string, string | null> }
);

export type SheetSaveAnswer = { status: 'saved'; version: number } | { status: 'conflict' };

export interface SheetPorts {
	load(): Promise<StoredSheet>;
	save(save: SheetSave): Promise<SheetSaveAnswer>;
	storage: Storage;
	user: string;
	file: string;
}

export interface EditorStatus {
	unsaved: boolean;
	/** The cells the person has to decide about, or `whole sheet` when the editor cannot tell. */
	conflict: string[] | 'whole sheet' | null;
	/** Drafts of other pages that wait for an answer. */
	offers: number;
}

export interface SheetEditor {
	open(): Promise<void>;
	shown(label: string): string;
	type(label: string, text: string): void;
	commit(): void;
	save(): Promise<void>;
	refresh(): Promise<void>;
	recover(): void;
	keepMine(): Promise<void>;
	takeTheirs(): Promise<void>;
	readonly status: EditorStatus;
}

export type SheetEditorFactory = (ports: SheetPorts) => SheetEditor;

export function textsOf(cells: SpreadsheetCells): Texts {
	return Object.fromEntries(Object.entries(cells).map(([label, cell]) => [label, rawText(cell)]));
}

/** Every value of a sheet, derived the way the Desk's grid derives it. */
export function evaluated(textAt: (label: string) => string | undefined, labels: Iterable<string>): SpreadsheetCells {
	const resolve = createGridResolver((col, row) => textAt(cellLabel(col, row)));
	const cells: SpreadsheetCells = {};
	for (const label of labels) {
		const at = parseCellRef(label);
		const text = textAt(label);
		if (at && text !== undefined) cells[label] = persistedCell(text, resolve(at.col, at.row));
	}
	return cells;
}

export const COLUMNS = 26;

/** `count` filled cells, with a sum at the end of every tenth row. */
export function sheetOf(count: number): SpreadsheetCells {
	const texts: Texts = {};
	for (let at = 0; at < count; at++) {
		const [col, row] = [at % COLUMNS, Math.floor(at / COLUMNS)];
		const sums = col === COLUMNS - 1 && row % 10 === 0;
		texts[cellLabel(col, row)] = sums ? `=SUM(A${row + 1}:Y${row + 1})` : String((at * 7919) % 1000);
	}
	return evaluated((label) => texts[label], Object.keys(texts));
}
