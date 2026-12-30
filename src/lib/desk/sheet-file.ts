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
import { areaOf, CHART_KINDS, chartAfterLines, type SheetChart } from './sheet-chart.ts';
import { type PersistedCell, persistedCell, rawText, type SpreadsheetCells } from './spreadsheet-cells.ts';

export const SHEET_FILE_KIND = 'desk-sheet';
export const SHEET_FILE_FORMAT = 2;
export const MOST_SHEETS = 20;

const BOUNDS: JsonBounds = { depth: 12, entries: 20 * MAX_SHEET_ROWS * MAX_SHEET_COLUMNS, stringLength: 100_000 };

const cell = v.strictObject({
	v: v.nullable(v.union([v.string(), v.pipe(v.number(), v.finite())])),
	f: v.optional(v.pipe(v.string(), v.startsWith('='))),
	t: v.optional(v.string()),
});

const isLabel = (label: string) => {
	const ref = parseCellRef(label);
	return ref !== null && cellLabel(ref.col, ref.row) === label;
};

const sheetEntries = {
	cells: v.record(v.pipe(v.string(), v.check(isLabel)), cell),
	columnMeta: v.optional(v.unknown()),
};

const oneSheet = v.strictObject({ kind: v.literal(SHEET_FILE_KIND), format: v.literal(1), ...sheetEntries });

const severalSheets = v.strictObject({
	kind: v.literal(SHEET_FILE_KIND),
	format: v.literal(SHEET_FILE_FORMAT),
	sheets: v.pipe(
		v.array(
			v.strictObject({
				name: v.string(),
				...sheetEntries,
				fixedRows: v.optional(v.literal(1)),
				chart: v.optional(
					v.strictObject({
						kind: v.picklist(CHART_KINDS),
						range: v.pipe(
							v.string(),
							v.check((range) => areaOf(range) !== null),
						),
					}),
				),
			}),
		),
		v.minLength(1),
		v.maxLength(MOST_SHEETS),
	),
});

const sheetFile = v.variant('format', [oneSheet, severalSheets]);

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

interface SheetContent {
	cells: SpreadsheetCells;
	/** The cells as they were read. One that returns to its old text gets its old form back. */
	opened: SpreadsheetCells;
	columnMeta?: JsonValue;
	fixesFirstRow: boolean;
	chart?: SheetChart;
}

const CONTENTS = new WeakMap<GridDocument, SheetContent>();

function sheetGrid(content: SheetContent): GridDocument {
	const { cells, opened, columnMeta, fixesFirstRow, chart } = content;
	const grid: GridDocument = {
		cells,
		reading: 'values',
		columnWidths: storedWidths(columnMeta),
		fixesFirstRow,
		chart,
		with(change) {
			if (change.kind === 'width')
				return sheetGrid({ ...content, columnMeta: withStoredWidth(columnMeta, change.col, change.width) });
			if (change.kind === 'first-row') return sheetGrid({ ...content, fixesFirstRow: change.fixed });
			if (change.kind === 'chart') return sheetGrid({ ...content, chart: change.chart });
			if (change.kind === 'lines') {
				return sheetGrid({
					cells: cellsAfterLines(cells, change.lines),
					opened: cellsAfterLines(opened, change.lines),
					columnMeta: columnMetaAfterLines(columnMeta, change.lines),
					fixesFirstRow,
					chart: chartAfterLines(chart, change.lines),
				});
			}
			const next = { ...cells };
			for (const { col, row, raw, look } of change.edits) {
				const label = cellLabel(col, row);
				const first = opened[label];
				const t = look === undefined ? (raw === '' ? undefined : (next[label] ?? first)?.t) : look || undefined;
				if (raw === '' && t === undefined) delete next[label];
				else if (first && rawText(first) === raw && (look === undefined || t === first.t)) next[label] = first;
				else next[label] = persistedCell(raw, raw.startsWith('=') || raw === '' ? null : parseLiteral(raw), t);
			}
			return sheetGrid({ ...content, cells: next });
		},
		toText() {
			return sheetsText([{ name: '', grid }]);
		},
	};
	CONTENTS.set(grid, content);
	return grid;
}

/** One sheet of a file. Only a file with several, or with one that a person named, stores a name. */
export interface NamedSheet {
	name: string;
	grid: GridDocument;
}

function entriesText({ cells, columnMeta }: SheetContent, indent: string): string {
	const lines = derivedCells(cells).map(
		([label, cell]) => `${indent}\t${JSON.stringify(label)}: ${JSON.stringify(cell)}`,
	);
	const body = lines.length > 0 ? `{\n${lines.join(',\n')}\n${indent}}` : '{}';
	const meta = columnMeta === undefined ? '' : `,\n${indent}"columnMeta": ${JSON.stringify(columnMeta)}`;
	return `${indent}"cells": ${body}${meta}`;
}

function contentOf(grid: GridDocument): SheetContent {
	const content = CONTENTS.get(grid);
	if (!content) throw new Error('This grid is no sheet.');
	return content;
}

/** The file of these sheets, in the first format for as long as that can hold them. */
export function sheetsText(sheets: readonly NamedSheet[]): string {
	const head = (format: number) => `{\n\t"kind": "${SHEET_FILE_KIND}",\n\t"format": ${format},\n`;
	const [first, second] = sheets;
	if (!second && !first.name && !first.grid.fixesFirstRow && !first.grid.chart)
		return `${head(1)}${entriesText(contentOf(first.grid), '\t')}\n}\n`;
	const written = sheets.map(({ name, grid }) => {
		const { fixesFirstRow, chart } = grid;
		return [
			`\t\t\t"name": ${JSON.stringify(name)}`,
			entriesText(contentOf(grid), '\t\t\t'),
			...(fixesFirstRow ? ['\t\t\t"fixedRows": 1'] : []),
			...(chart ? [`\t\t\t"chart": ${JSON.stringify(chart)}`] : []),
		].join(',\n');
	});
	return `${head(SHEET_FILE_FORMAT)}\t"sheets": [\n${written.map((sheet) => `\t\t{\n${sheet}\n\t\t}`).join(',\n')}\n\t]\n}\n`;
}

export const emptySheet = (): GridDocument => sheetGrid({ cells: {}, opened: {}, fixesFirstRow: false });

/** Null for anything that is not exactly this format: writing it back would lose what was not understood. */
export function readSheets(value: unknown): NamedSheet[] | null {
	const plain = copyBoundedJson(value, BOUNDS);
	const read = plain.ok && v.safeParse(sheetFile, plain.value);
	if (!read || !read.success) return null;
	const stored = read.output.format === 1 ? [{ name: '', ...read.output }] : read.output.sheets;
	return stored.map(({ name, cells, columnMeta, ...more }) => ({
		name,
		grid: sheetGrid({
			cells,
			opened: cells,
			columnMeta: columnMeta as JsonValue | undefined,
			fixesFirstRow: 'fixedRows' in more && more.fixedRows === 1,
			chart: 'chart' in more ? more.chart : undefined,
		}),
	}));
}
