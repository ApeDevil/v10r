import type { CellNotation } from './cell-notation.ts';
import { parseCellRef } from './formula.ts';
import type { GridDocument } from './grid-document.ts';
import { emptySheet } from './sheet-file.ts';
import { rawText } from './spreadsheet-cells.ts';

/** A sheet of what a table of text shows. Numbers and days count as such, and nothing becomes a formula. */
export function sheetOfTable(table: GridDocument, notation: Pick<CellNotation, 'read'>): GridDocument {
	const edits = Object.entries(table.cells).flatMap(([label, cell]) => {
		const at = parseCellRef(label);
		const text = rawText(cell).trim();
		return at && text ? [{ ...at, raw: text.startsWith('=') ? `'${text}` : notation.read(text) }] : [];
	});
	return Object.entries(table.columnWidths).reduce(
		(sheet, [col, width]) => sheet.with({ kind: 'width', col: Number(col), width }),
		emptySheet().with({ kind: 'cells', edits }),
	);
}
