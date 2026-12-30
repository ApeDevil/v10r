import { widthsAfterLines, withWidth } from './column-widths.ts';
import { cellLabel, MAX_SHEET_ROWS } from './formula.ts';
import {
	type CellEdit,
	type ColumnWidths,
	type GridDocument,
	type GridProblem,
	type LineChange,
	MAX_SHEET_COLUMNS,
} from './grid-document.ts';
import type { SpreadsheetCells } from './spreadsheet-cells.ts';

interface CsvField {
	/** The field as it stands in the file, with its quotes. */
	raw: string;
	value: string;
}

interface CsvRow {
	fields: readonly CsvField[];
	/** The line break after the row; empty after a last row without one. */
	end: string;
}

interface CsvLayout {
	mark: string;
	separator: string;
	lineBreak: string;
	endsWithBreak: boolean;
	/** The rows as they were opened. A field that returns to its old value gets its old quotes back. */
	opened: readonly CsvRow[];
}

const BYTE_ORDER_MARK = '\uFEFF';
/** In a tie the first wins: beside semicolons a comma is mostly a decimal comma. */
const SEPARATORS = [';', ',', '\t'];
const EMPTY_FIELD: CsvField = { raw: '', value: '' };

const QUOTED = '"[^"]*(?:""[^"]*)*"';
const QUOTED_FIELD = new RegExp(`(^|[;,\\t\\r\\n])${QUOTED}`, 'g');

function separatorOf(text: string): string {
	const [firstRow] = text.replace(QUOTED_FIELD, '$1').split(/[\r\n]/, 1);
	const fields = (separator: string) => firstRow.split(separator).length;
	const most = SEPARATORS.reduce((best, next) => (fields(next) > fields(best) ? next : best));
	return fields(most) > 1 ? most : ',';
}

function readRows(text: string, separator: string): CsvRow[] | GridProblem {
	const field = new RegExp(`(${QUOTED}|(?!")[^${separator}\\r\\n]*)(${separator}|\\r\\n|\\n|\\r|$)`, 'y');
	const rows: CsvRow[] = [];
	let fields: CsvField[] = [];
	while (field.lastIndex < text.length || fields.length > 0) {
		const found = field.exec(text);
		if (!found) return 'broken';
		const [, raw, end] = found;
		fields.push({ raw, value: raw.startsWith('"') ? raw.slice(1, -1).replaceAll('""', '"') : raw });
		if (fields.length > MAX_SHEET_COLUMNS) return 'too-large';
		if (end === separator) continue;
		rows.push({ fields, end });
		if (rows.length > MAX_SHEET_ROWS) return 'too-large';
		fields = [];
	}
	return rows;
}

function writtenField(value: string, before: CsvField, separator: string): CsvField {
	const lineBreak = before.value.match(/\r\n|\r|\n/)?.[0];
	const kept = lineBreak ? value.replace(/\r\n|\r|\n/g, lineBreak) : value;
	const needsQuotes = before.raw.startsWith('"') || kept.includes(separator) || /["\r\n]/.test(kept);
	return { raw: needsQuotes ? `"${kept.replaceAll('"', '""')}"` : kept, value: kept };
}

/** The rows of a text whose fields are parted by `separator`, as a spreadsheet program copies them. */
export function readFields(text: string, separator: string): string[][] | GridProblem {
	const rows = readRows(text, separator);
	return typeof rows === 'string' ? rows : rows.map(({ fields }) => fields.map(({ value }) => value));
}

function withEdits(rows: readonly CsvRow[], layout: CsvLayout, edits: readonly CellEdit[]): readonly CsvRow[] {
	const next = [...rows];
	const copied = new Map<number, CsvField[]>();
	for (const { col, row, raw } of edits) {
		const before = next[row]?.fields[col] ?? EMPTY_FIELD;
		const opened = layout.opened[row]?.fields[col];
		const field = opened?.value === raw ? opened : writtenField(raw, opened ?? before, layout.separator);
		if (field.raw === before.raw) continue;
		while (next.length <= row) {
			const last = next.at(-1);
			if (last && !last.end) next[next.length - 1] = { ...last, end: layout.lineBreak };
			next.push({ fields: [EMPTY_FIELD], end: layout.endsWithBreak ? layout.lineBreak : '' });
		}
		const fields = copied.get(row) ?? [...next[row].fields];
		while (fields.length <= col) fields.push(EMPTY_FIELD);
		fields[col] = field;
		copied.set(row, fields);
		next[row] = { ...next[row], fields };
	}
	return copied.size > 0 ? next : rows;
}

function withLineChange<T>(lines: readonly T[], { kind, at, count }: LineChange, most: number, empty: () => T): T[] {
	const next = [...lines];
	if (kind === 'delete') next.splice(at, count);
	else if (at < next.length) next.splice(at, 0, ...Array.from({ length: count }, empty));
	return next.slice(0, most);
}

function withLines(rows: readonly CsvRow[], layout: CsvLayout, change: LineChange): readonly CsvRow[] {
	if (change.axis === 'column') {
		return rows.map((row) => {
			const fields = withLineChange(row.fields, change, MAX_SHEET_COLUMNS, () => EMPTY_FIELD);
			return { ...row, fields: fields.length > 0 ? fields : [EMPTY_FIELD] };
		});
	}
	const width = rows[Math.min(change.at, rows.length - 1)]?.fields.length ?? 1;
	const next = withLineChange(rows, change, MAX_SHEET_ROWS, () => ({
		fields: Array.from({ length: width }, () => EMPTY_FIELD),
		end: layout.lineBreak,
	}));
	const last = next.at(-1);
	if (last?.end && !layout.endsWithBreak) next[next.length - 1] = { ...last, end: '' };
	return next;
}

function csvGrid(rows: readonly CsvRow[], layout: CsvLayout, columnWidths: ColumnWidths = {}): GridDocument {
	return {
		reading: 'text',
		get cells() {
			const cells: SpreadsheetCells = {};
			rows.forEach(({ fields }, row) => {
				fields.forEach(({ value }, col) => {
					if (value !== '') cells[cellLabel(col, row)] = { v: value };
				});
			});
			return cells;
		},
		columnWidths,
		with(change) {
			switch (change.kind) {
				case 'cells': {
					const next = withEdits(rows, layout, change.edits);
					return next === rows ? this : csvGrid(next, layout, columnWidths);
				}
				case 'lines':
					return csvGrid(
						withLines(rows, layout, change.lines),
						{ ...layout, opened: withLines(layout.opened, layout, change.lines) },
						widthsAfterLines(columnWidths, change.lines),
					);
				case 'width':
					return csvGrid(rows, layout, withWidth(columnWidths, change.col, change.width));
				default:
					return this;
			}
		},
		toText: () =>
			layout.mark + rows.map(({ fields, end }) => fields.map(({ raw }) => raw).join(layout.separator) + end).join(''),
	};
}

export function readCsvGrid(text: string): GridDocument | GridProblem {
	const mark = text.startsWith(BYTE_ORDER_MARK) ? BYTE_ORDER_MARK : '';
	const body = text.slice(mark.length);
	const separator = separatorOf(body);
	const rows = readRows(body, separator);
	if (typeof rows === 'string') return rows;
	return csvGrid(rows, {
		mark,
		separator,
		lineBreak: rows[0]?.end || '\n',
		endsWithBreak: rows.length === 0 || rows.at(-1)?.end !== '',
		opened: rows,
	});
}

/** Spreadsheet programs run such a cell as a formula, even where the file only means text. */
export const looksLikeFormula = (value: string) => /^[=@\t\r]|^[+-](?![\d.,\s]*$)/.test(value);
