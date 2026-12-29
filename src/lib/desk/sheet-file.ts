import * as v from 'valibot';
import { copyBoundedJson, type JsonBounds, type JsonValue } from '#lib/dynamic-attributes/json.ts';
import {
	type CellValue,
	cellLabel,
	colLabel,
	createGridResolver,
	MAX_SHEET_ROWS,
	parseCellRef,
	parseLiteral,
} from './formula.ts';
import { formulaAfterLines, movedLine } from './formula-references.ts';
import { type ColumnWidths, type GridDocument, type LineChange, MAX_SHEET_COLUMNS } from './grid-document.ts';
import { type PersistedCell, persistedCell, rawText, type SpreadsheetCells } from './spreadsheet-cells.ts';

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

type ColumnMeta = { [column: string]: JsonValue };

const isObject = (value: JsonValue | undefined): value is ColumnMeta =>
	value !== null && typeof value === 'object' && !Array.isArray(value);

const columnOf = (name: string) => parseCellRef(`${name}1`)?.col;

function storedWidths(columnMeta: JsonValue | undefined): ColumnWidths {
	if (!isObject(columnMeta)) return {};
	return Object.fromEntries(
		Object.entries(columnMeta).flatMap(([name, settings]) => {
			const col = columnOf(name);
			const width = isObject(settings) ? settings.width : undefined;
			return col === undefined || typeof width !== 'number' ? [] : [[col, width]];
		}),
	);
}

function withStoredWidth(columnMeta: JsonValue | undefined, col: number, width: number | undefined) {
	if (columnMeta !== undefined && !isObject(columnMeta)) return columnMeta;
	const name = colLabel(col);
	const { [name]: before, ...others } = columnMeta ?? {};
	const { width: _, ...settings } = isObject(before) ? before : {};
	const next = width === undefined ? settings : { ...settings, width };
	return Object.keys(next).length > 0 ? { ...others, [name]: next } : others;
}

function columnMetaAfterLines(columnMeta: JsonValue | undefined, lines: LineChange) {
	if (lines.axis === 'row' || !isObject(columnMeta)) return columnMeta;
	return Object.fromEntries(
		Object.entries(columnMeta).flatMap(([name, settings]) => {
			const col = columnOf(name);
			const to = col === undefined ? undefined : movedLine(col, lines);
			if (to === null || (to !== undefined && to >= MAX_SHEET_COLUMNS)) return [];
			return [[to === undefined ? name : colLabel(to), settings]];
		}),
	);
}

function cellsAfterLines(cells: SpreadsheetCells, lines: LineChange): SpreadsheetCells {
	return Object.fromEntries(
		Object.entries(cells).flatMap(([label, cell]) => {
			const at = parseCellRef(label);
			const line = at && movedLine(lines.axis === 'row' ? at.row : at.col, lines);
			if (!at || line === null) return [];
			const moved = lines.axis === 'row' ? cellLabel(at.col, line) : cellLabel(line, at.row);
			return [[moved, cell.f ? { ...cell, f: formulaAfterLines(cell.f, lines) } : cell]];
		}),
	);
}

function sheetGrid(cells: SpreadsheetCells, opened: SpreadsheetCells, columnMeta?: JsonValue): GridDocument {
	return {
		cells,
		reading: 'values',
		columnWidths: storedWidths(columnMeta),
		with(change) {
			if (change.kind === 'width')
				return sheetGrid(cells, opened, withStoredWidth(columnMeta, change.col, change.width));
			if (change.kind === 'lines') {
				return sheetGrid(
					cellsAfterLines(cells, change.lines),
					cellsAfterLines(opened, change.lines),
					columnMetaAfterLines(columnMeta, change.lines),
				);
			}
			const next = { ...cells };
			for (const { col, row, raw } of change.edits) {
				const label = cellLabel(col, row);
				const first = opened[label];
				if (raw === '') delete next[label];
				else if (first && rawText(first) === raw) next[label] = first;
				else
					next[label] = persistedCell(raw, raw.startsWith('=') ? null : parseLiteral(raw), (next[label] ?? first)?.t);
			}
			return sheetGrid(next, opened, columnMeta);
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
