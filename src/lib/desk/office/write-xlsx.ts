import { createStoredZip } from '#lib/workspace/stored-zip.ts';
import { isDay, numberParts } from '../cell-literal.ts';
import { type CellLook, readLook } from '../cell-look.ts';
import { colLabel, createGridResolver, isFormulaError, parseCellRef, parseLiteral } from '../formula.ts';
import { rewrittenFormula } from '../formula-syntax.ts';
import type { GridDocument } from '../grid-document.ts';
import type { NamedSheet } from '../sheet-file.ts';
import { rawText } from '../spreadsheet-cells.ts';
import { numberFormatOf } from './number-format.ts';

const DAY_MS = 86_400_000;
const EPOCH = Date.UTC(1899, 11, 30);
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const RELATIONS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PACKAGE = 'http://schemas.openxmlformats.org/package/2006';
const FIRST_OWN_FORMAT = 164;
const LONGEST_NAME = 31;

/** XML has no way to write the control characters that a cell may hold. */
// biome-ignore lint/suspicious/noControlCharactersInRegex: the characters themselves are what has to go.
const UNWRITABLE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]|\p{Cs}/gu;
const MARKS: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
const escaped = (text: string) => text.replace(UNWRITABLE, '').replace(/[&<>"]/g, (mark) => MARKS[mark]);

/** Names that Excel accepts: short, without some signs, and each only once. */
export function workbookNames(names: readonly string[], usual: string): string[] {
	const taken = new Set<string>();
	return names.map((name, at) => {
		const base = name.replace(/[[\]:*?/\\]/g, ' ').replace(/^['\s]+|['\s]+$/g, '') || `${usual} ${at + 1}`;
		let free = base.slice(0, LONGEST_NAME);
		for (let copy = 2; taken.has(free.toLowerCase()); copy++) {
			const ending = ` (${copy})`;
			free = base.slice(0, LONGEST_NAME - ending.length) + ending;
		}
		taken.add(free.toLowerCase());
		return free;
	});
}

/** The cell formats of one workbook, each once. */
class Formats {
	readonly #known = new Map<string, number>([['false|General', 0]]);

	indexOf(bold: boolean, code: string): number {
		const key = `${bold}|${code}`;
		const index = this.#known.get(key) ?? this.#known.size;
		this.#known.set(key, index);
		return index;
	}

	toXml(): string {
		const formats = [...this.#known.keys()].map((key) => key.split(/\|(.*)/s));
		const codes = [...new Set(formats.map(([, code]) => code).filter((code) => code !== 'General'))];
		const idOf = (code: string) => (code === 'General' ? 0 : FIRST_OWN_FORMAT + codes.indexOf(code));
		const written = codes.map((code) => `<numFmt numFmtId="${idOf(code)}" formatCode="${escaped(code)}"/>`).join('');
		const font = (bold: string) => `<font>${bold}<sz val="11"/><name val="Calibri"/><family val="2"/></font>`;
		const xfs = formats.map(
			([bold, code]) =>
				`<xf numFmtId="${idOf(code)}" fontId="${bold === 'true' ? 1 : 0}" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/>`,
		);
		return `${HEAD}<styleSheet xmlns="${MAIN}">${codes.length > 0 ? `<numFmts count="${codes.length}">${written}</numFmts>` : ''}<fonts count="2">${font('')}${font('<b/>')}</fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${xfs.length}">${xfs.join('')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
	}
}

/** Other programs know only the longer name. */
const formulaElsewhere = (raw: string) =>
	rewrittenFormula(raw, ({ kind, text }) => (kind === 'name' && text.toUpperCase() === 'AVG' ? 'AVERAGE' : text)).slice(
		1,
	);

/** The look of an amount that was typed with its sign, such as `12.50 €`. */
function typedLook(raw: string, look: CellLook): string {
	const parts = numberParts(raw);
	if (!parts || look.unit) return numberFormatOf(look);
	const decimals = look.decimals ?? parts.digits.split('.')[1]?.length ?? 0;
	const digits = `#,##0${decimals > 0 ? `.${'0'.repeat(decimals)}` : ''}`;
	const quoted = (sign: string) => (sign ? `"${sign.replaceAll('"', '')}"` : '');
	if (parts.after === '%') return numberFormatOf({ ...look, unit: '%', decimals });
	if (parts.before || parts.after) return `${quoted(parts.before)}${digits}${quoted(parts.after)}`;
	return look.decimals === null && decimals === 0 ? 'General' : numberFormatOf({ ...look, decimals });
}

function sheetXml({ cells, columnWidths, fixesFirstRow, reading }: GridDocument, formats: Formats): string {
	const isText = reading === 'text';
	const resolve = createGridResolver((col, row) => {
		const cell = cells[`${colLabel(col)}${row + 1}`];
		return cell && rawText(cell);
	});
	const rows = new Map<number, { col: number; xml: string }[]>();
	for (const [label, cell] of Object.entries(cells)) {
		const at = parseCellRef(label);
		if (!at) continue;
		const raw = rawText(cell);
		const look = readLook(cell.t);
		const isFormula = !isText && raw.startsWith('=');
		const value = isFormula ? resolve(at.col, at.row) : isText ? raw : parseLiteral(raw);
		const day = !isText && isDay(value) ? (Date.parse(value) - EPOCH) / DAY_MS : null;
		const code =
			day !== null ? 'yyyy\\-mm\\-dd' : isFormula ? numberFormatOf(look) : isText ? '@' : typedLook(raw, look);
		const start = `<c r="${label}" s="${formats.indexOf(look.bold, code)}"`;
		const formula = isFormula ? `<f>${escaped(formulaElsewhere(raw))}</f>` : '';
		const number = day ?? (typeof value === 'number' && Number.isFinite(value) ? value : null);
		const text = String(value ?? '');
		let xml = `${start}/>`;
		if (number !== null) xml = `${start}>${formula}<v>${number}</v></c>`;
		else if (isFormula)
			xml = `${start} t="${isFormulaError(value) ? 'e' : 'str'}">${formula}<v>${escaped(text)}</v></c>`;
		else if (raw !== '') xml = `${start} t="inlineStr"><is><t xml:space="preserve">${escaped(text)}</t></is></c>`;
		rows.set(at.row, [...(rows.get(at.row) ?? []), { col: at.col, xml }]);
	}
	const data = [...rows]
		.sort(([a], [b]) => a - b)
		.map(([row, line]) => {
			const written = line.sort((a, b) => a.col - b.col).map(({ xml }) => xml);
			return `<row r="${row + 1}">${written.join('')}</row>`;
		});
	const widths = Object.entries(columnWidths).map(
		([col, width]) =>
			`<col min="${Number(col) + 1}" max="${Number(col) + 1}" width="${((width - 5) / 7).toFixed(2)}" customWidth="1"/>`,
	);
	const view = fixesFirstRow
		? '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'
		: '';
	return `${HEAD}<worksheet xmlns="${MAIN}">${view}${widths.length > 0 ? `<cols>${widths.join('')}</cols>` : ''}<sheetData>${data.join('')}</sheetData></worksheet>`;
}

/** An Excel workbook with these sheets: contents, formulas with their results, widths, and the looks this Desk knows. */
export function writeXlsx(sheets: readonly NamedSheet[], usualName: string, at = new Date()): Blob {
	const formats = new Formats();
	const names = workbookNames(
		sheets.map(({ name }) => name),
		usualName,
	);
	const pages = sheets.map(({ grid }) => sheetXml(grid, formats));
	const sheetType = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
	const parts: Record<string, string> = {
		'[Content_Types].xml': `${HEAD}<Types xmlns="${PACKAGE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${sheetType}.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${sheetType}.styles+xml"/>${pages.map((_, page) => `<Override PartName="/xl/worksheets/sheet${page + 1}.xml" ContentType="${sheetType}.worksheet+xml"/>`).join('')}</Types>`,
		'_rels/.rels': `${HEAD}<Relationships xmlns="${PACKAGE}/relationships"><Relationship Id="rId1" Type="${RELATIONS}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
		'xl/workbook.xml': `${HEAD}<workbook xmlns="${MAIN}" xmlns:r="${RELATIONS}"><sheets>${names.map((name, page) => `<sheet name="${escaped(name)}" sheetId="${page + 1}" r:id="rId${page + 1}"/>`).join('')}</sheets></workbook>`,
		'xl/_rels/workbook.xml.rels': `${HEAD}<Relationships xmlns="${PACKAGE}/relationships">${names.map((_, page) => `<Relationship Id="rId${page + 1}" Type="${RELATIONS}/worksheet" Target="worksheets/sheet${page + 1}.xml"/>`).join('')}<Relationship Id="rId${names.length + 1}" Type="${RELATIONS}/styles" Target="styles.xml"/></Relationships>`,
		'xl/styles.xml': formats.toXml(),
	};
	pages.forEach((page, number) => {
		parts[`xl/worksheets/sheet${number + 1}.xml`] = page;
	});
	const zip = createStoredZip(at);
	for (const [name, xml] of Object.entries(parts)) zip.add(name, new TextEncoder().encode(xml));
	return new Blob([zip.finish()], { type: `${sheetType}.sheet` });
}
