import { lookWords } from '#lib/desk/cell-look.ts';
import { emptySheet } from '#lib/desk/sheet-file.ts';
import type { JsonValue } from '#lib/dynamic-attributes/index.ts';
import type { LooseFile } from '#lib/workspace/loose-files.ts';

export const EXAMPLE_NAMES = ['trip', 'budget', 'novel'] as const;
export type ExampleName = (typeof EXAMPLE_NAMES)[number];

/** The first cell of the first row is A1. A sheet's widths are in pixels, its cells in the stored form. Row 1 is the first `bold` one. */
export type ExampleFile =
	| { path: string; text: string }
	| { path: string; rows: readonly (readonly string[])[]; widths: readonly number[]; bold: readonly number[] }
	| { path: string; fields: readonly (readonly [label: string, value: string | number])[] };

export interface ExampleProject {
	name: string;
	/** The first one is opened. */
	files: readonly ExampleFile[];
}

const LONG_TEXT = 60;

const isAmount = (raw: string) => /^[=\d]/.test(raw) && !raw.endsWith('%');

function sheetText({ rows, widths, bold }: Extract<ExampleFile, { rows: unknown }>): string {
	const edits = rows.flatMap((cells, row) =>
		cells.map((raw, col) => {
			const look = { bold: bold.includes(row + 1), unit: null, decimals: isAmount(raw) ? 2 : null };
			return { col, row, raw, look: lookWords(look) };
		}),
	);
	const filled = emptySheet().with({ kind: 'cells', edits });
	return widths.reduce((grid, width, col) => grid.with({ kind: 'width', col, width }), filled).toText();
}

function fieldOf([label, value]: readonly [string, string | number], at: number): { [name: string]: JsonValue } {
	const kind = typeof value === 'number' ? 'number' : value.length > LONG_TEXT ? 'multiline' : 'text';
	return { config: {}, id: `att_${String(at).padStart(10, '0')}`, kind, label, value };
}

function contentOf(file: ExampleFile): string {
	if ('text' in file) return file.text;
	if ('rows' in file) return sheetText(file);
	return `${JSON.stringify({ attributes: file.fields.map(fieldOf), format: 1, removed: [] }, null, '\t')}\n`;
}

/** The example as ordinary files, which a project takes in like any others. */
export const exampleFiles = ({ files }: ExampleProject): LooseFile[] =>
	files.map((file) => {
		const name = file.path.slice(file.path.lastIndexOf('/') + 1);
		return { path: file.path, file: new File([contentOf(file)], name) };
	});
