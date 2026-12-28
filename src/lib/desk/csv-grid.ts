import { cellLabel, MAX_SHEET_ROWS } from './formula.ts';
import { type GridDocument, type GridProblem, MAX_SHEET_COLUMNS } from './grid-document.ts';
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

function csvGrid(rows: readonly CsvRow[], layout: CsvLayout): GridDocument {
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
		withCell(col, row, raw) {
			const before = rows[row]?.fields[col] ?? EMPTY_FIELD;
			const opened = layout.opened[row]?.fields[col];
			const field = opened?.value === raw ? opened : writtenField(raw, opened ?? before, layout.separator);
			if (field.raw === before.raw) return this;
			const next = [...rows];
			while (next.length <= row) {
				const last = next.at(-1);
				if (last && !last.end) next[next.length - 1] = { ...last, end: layout.lineBreak };
				next.push({ fields: [EMPTY_FIELD], end: layout.endsWithBreak ? layout.lineBreak : '' });
			}
			const fields = [...next[row].fields];
			while (fields.length <= col) fields.push(EMPTY_FIELD);
			fields[col] = field;
			next[row] = { ...next[row], fields };
			return csvGrid(next, layout);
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
