import { readSheetGrid, SHEET_FILE_FORMAT, SHEET_FILE_KIND } from '#lib/desk/sheet-file.ts';
import type { JsonValue } from '#lib/dynamic-attributes/index.ts';
import type { LooseFile } from '#lib/workspace/loose-files.ts';

export const EXAMPLE_NAMES = ['trip', 'budget', 'novel'] as const;
export type ExampleName = (typeof EXAMPLE_NAMES)[number];

/** The first cell of the first row is A1. A sheet's widths are in pixels, its cells in the stored form. */
export type ExampleFile =
	| { path: string; text: string }
	| { path: string; rows: readonly (readonly string[])[]; widths: readonly number[] }
	| { path: string; fields: readonly (readonly [label: string, value: string | number])[] };

export interface ExampleProject {
	name: string;
	/** The first one is opened. */
	files: readonly ExampleFile[];
}

const LONG_TEXT = 60;

function sheetText(rows: readonly (readonly string[])[], widths: readonly number[]): string {
	let grid = readSheetGrid({ kind: SHEET_FILE_KIND, format: SHEET_FILE_FORMAT, cells: {} });
	const edits = rows.flatMap((cells, row) => cells.map((raw, col) => ({ col, row, raw })));
	grid = grid?.with({ kind: 'cells', edits }) ?? null;
	for (const [col, width] of widths.entries()) grid = grid?.with({ kind: 'width', col, width }) ?? null;
	return grid?.toText() ?? '';
}

function fieldOf([label, value]: readonly [string, string | number], at: number): { [name: string]: JsonValue } {
	const kind = typeof value === 'number' ? 'number' : value.length > LONG_TEXT ? 'multiline' : 'text';
	return { config: {}, id: `att_${String(at).padStart(10, '0')}`, kind, label, value };
}

function contentOf(file: ExampleFile): string {
	if ('text' in file) return file.text;
	if ('rows' in file) return sheetText(file.rows, file.widths);
	return `${JSON.stringify({ attributes: file.fields.map(fieldOf), format: 1, removed: [] }, null, '\t')}\n`;
}

/** The example as ordinary files, which a project takes in like any others. */
export const exampleFiles = ({ files }: ExampleProject): LooseFile[] =>
	files.map((file) => {
		const name = file.path.slice(file.path.lastIndexOf('/') + 1);
		return { path: file.path, file: new File([contentOf(file)], name) };
	});
