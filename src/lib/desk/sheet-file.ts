import * as v from 'valibot';
import { copyBoundedJson, type JsonBounds, type JsonValue } from '#lib/dynamic-attributes/json.ts';
import {
	type CellValue,
	cellLabel,
	createGridResolver,
	MAX_SHEET_ROWS,
	parseCellRef,
	parseLiteral,
} from './formula.ts';
import { type GridDocument, MAX_SHEET_COLUMNS } from './grid-document.ts';
import { type PersistedCell, rawText, type SpreadsheetCells } from './spreadsheet-cells.ts';

export const SHEET_FILE_KIND = 'desk-sheet';
export const SHEET_FILE_FORMAT = 1;

const BOUNDS: JsonBounds = { depth: 12, entries: 5 * MAX_SHEET_ROWS * MAX_SHEET_COLUMNS, stringLength: 100_000 };

const cell = v.strictObject({
	v: v.nullable(v.union([v.string(), v.pipe(v.number(), v.finite())])),
	f: v.optional(v.pipe(v.string(), v.startsWith('='))),
	t: v.optional(v.string()),
});

const isLabel = (label: string) => {
	const ref = parseCellRef(label);
	return ref !== null && cellLabel(ref.col, ref.row) === label;
};

const sheetFile = v.strictObject({
	kind: v.literal(SHEET_FILE_KIND),
	format: v.literal(SHEET_FILE_FORMAT),
	cells: v.record(v.pipe(v.string(), v.check(isLabel)), cell),
	columnMeta: v.optional(v.unknown()),
});

/** A number is stored as one only when it reads back as the same characters: `007` and long digits stay text. */
function typedCell(raw: string, format?: string): PersistedCell {
	const value = parseLiteral(raw);
	const cell: PersistedCell = raw.startsWith('=')
		? { v: null, f: raw }
		: { v: typeof value === 'number' && String(value) !== raw ? raw : value };
	return format === undefined ? cell : { ...cell, t: format };
}

function derivedCells(cells: SpreadsheetCells): [string, PersistedCell][] {
	const resolve = createGridResolver((col, row) => {
		const cell = cells[cellLabel(col, row)];
		return cell && rawText(cell);
	});
	return Object.entries(cells)
		.map(([label, cell]) => ({ label, cell, at: parseCellRef(label) ?? { col: 0, row: 0 } }))
		.sort((a, b) => a.at.row - b.at.row || a.at.col - b.at.col)
		.map(({ label, cell, at }) => [label, cell.f ? { ...cell, v: storable(resolve(at.col, at.row)) } : cell]);
}

/** JSON has no infinity, so a result without a finite value is stored as the error it is. */
const storable = (value: CellValue): CellValue =>
	typeof value === 'number' && !Number.isFinite(value) ? '#ERROR' : value;

function sheetGrid(cells: SpreadsheetCells, opened: SpreadsheetCells, columnMeta?: JsonValue): GridDocument {
	return {
		cells,
		reading: 'values',
		withCell(col, row, raw) {
			const label = cellLabel(col, row);
			const { [label]: before, ...others } = cells;
			const first = opened[label];
			if (raw === '') return before ? sheetGrid(others, opened, columnMeta) : this;
			const next = first && rawText(first) === raw ? first : typedCell(raw, (before ?? first)?.t);
			return sheetGrid({ ...cells, [label]: next }, opened, columnMeta);
		},
		toText() {
			const lines = derivedCells(cells).map(([label, cell]) => `\t\t${JSON.stringify(label)}: ${JSON.stringify(cell)}`);
			const meta = columnMeta === undefined ? '' : `,\n\t"columnMeta": ${JSON.stringify(columnMeta)}`;
			const body = lines.length > 0 ? `{\n${lines.join(',\n')}\n\t}` : '{}';
			return `{\n\t"kind": "${SHEET_FILE_KIND}",\n\t"format": ${SHEET_FILE_FORMAT},\n\t"cells": ${body}${meta}\n}\n`;
		},
	};
}

/** Null for anything that is not exactly this format: writing it back would lose what was not understood. */
export function readSheetGrid(value: unknown): GridDocument | null {
	const plain = copyBoundedJson(value, BOUNDS);
	const read = plain.ok && v.safeParse(sheetFile, plain.value);
	if (!read || !read.success) return null;
	const { cells, columnMeta } = read.output;
	return sheetGrid(cells, cells, columnMeta as JsonValue | undefined);
}
