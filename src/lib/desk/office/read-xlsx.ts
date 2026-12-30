import { readLook } from '../cell-look.ts';
import { NARROWEST_COLUMN, WIDEST_COLUMN } from '../column-widths.ts';
import { cellLabel, createGridResolver, isFormulaError, isKnownFormula, MAX_SHEET_ROWS } from '../formula.ts';
import { copiedFormula } from '../formula-references.ts';
import { type CellEdit, MAX_SHEET_COLUMNS } from '../grid-document.ts';
import { emptySheet, MOST_SHEETS, type NamedSheet } from '../sheet-file.ts';
import { readNumberFormat, type StoredNumber } from './number-format.ts';
import { OfficeFileError, unpackOfficeFile } from './unpack-office-file.ts';
import {
	attributeOf,
	elementAt,
	elementsOf,
	isSwitchedOn,
	readXml,
	textOfElement,
	type XmlElement,
} from './xml-elements.ts';

export interface ReadWorkbook {
	sheets: NamedSheet[];
	/** Formulas that mean nothing here, or something else. Their last result stands in their place. */
	formulasLost: number;
}

interface CellStyle {
	bold: boolean;
	number: StoredNumber;
}

interface Styles {
	at: (cell: XmlElement) => CellStyle;
	strings: readonly string[];
	firstDay: number;
}

const DAY_MS = 86_400_000;
const EPOCH_1900 = Date.UTC(1899, 11, 30);
const EPOCH_1904 = Date.UTC(1904, 0, 1);
const USUAL_NAME = /^(?:Sheet|Tabelle|Лист) ?1$/;
const PART = /^\/?xl\/(?:workbook|styles|sharedStrings|worksheets\/[^/]+)\.xml$|^\/?xl\/_rels\/workbook\.xml\.rels$/i;

const plainText = (text: string) => text.trim().replace(/\s*[\r\n]\s*/g, ' ');

/** The words of a rich text without the reading aids that Japanese adds to them. */
const richText = (element: XmlElement | undefined): string =>
	elementsOf(element)
		.filter(({ name }) => name === 't' || name === 'r')
		.map((part) => textOfElement(part.name === 't' ? part : elementAt(part, 't')))
		.join('');

function readStyles(styles: XmlElement | undefined): (index: number) => CellStyle {
	const codes = new Map(
		elementsOf(elementAt(styles, 'numFmts'), 'numFmt').map(({ attributes }) => [
			Number(attributes.numFmtId),
			attributes.formatCode,
		]),
	);
	const fonts = elementsOf(elementAt(styles, 'fonts'), 'font').map((font) => isSwitchedOn(elementAt(font, 'b')));
	const known = elementsOf(elementAt(styles, 'cellXfs'), 'xf').map(({ attributes }) => {
		const id = Number(attributes.numFmtId ?? 0);
		const bold = fonts[Number(attributes.fontId ?? 0)] ?? false;
		return { bold, number: readNumberFormat(id, codes.get(id), bold) };
	});
	return (index) => known[index] ?? { bold: false, number: readNumberFormat(0) };
}

function momentText(days: number, { hasDay, hasTime }: { hasDay: boolean; hasTime: boolean }, firstDay: number) {
	const time = new Date(firstDay + Math.round((days * DAY_MS) / 1000) * 1000);
	if (Number.isNaN(time.getTime())) return String(days);
	const [day, clock] = time.toISOString().slice(0, 19).split('T');
	return [hasDay && day, hasTime && clock.replace(/:00$/, '')].filter(Boolean).join(' ');
}

const shortNumber = (value: number) => String(Number(value.toPrecision(15)));

interface Content {
	raw: string;
	look: string;
	/** What the other program calculated last. */
	result: string | number | null;
}

function contentOf(cell: XmlElement, { at, strings, firstDay }: Styles): Content {
	const { bold, number } = at(cell);
	const stored = textOfElement(elementAt(cell, 'v'));
	const words = (text: string): Content => {
		const raw = plainText(text);
		return { raw: raw.startsWith('=') ? `'${raw}` : raw, look: bold ? 'bold' : '', result: raw };
	};
	switch (cell.attributes.t) {
		case 's':
			return words(strings[Number(stored)] ?? '');
		case 'inlineStr':
			return words(richText(elementAt(cell, 'is')));
		case 'b':
			return words(stored === '1' ? 'TRUE' : 'FALSE');
		case 'str':
		case 'e':
			return words(stored);
		case 'd':
			return words(stored.replace(/T00:00:00.*$/, '').replace('T', ' '));
	}
	if (stored === '' || !Number.isFinite(Number(stored))) return { ...words(stored), result: null };
	const value = Number(stored);
	if (number.is === 'moment') return words(momentText(value, number, firstDay));
	const { unit, decimals } = readLook(number.look);
	if (unit === '%' && !elementAt(cell, 'f')) {
		const share = value * 100;
		const raw = decimals === null ? shortNumber(share) : shortNumber(Number(share.toFixed(decimals)));
		if (Math.abs(Number(raw) - share) < 1e-9) return { raw: `${raw}%`, look: number.look, result: value };
	}
	return { raw: shortNumber(value), look: number.look, result: value };
}

/** `B7` as a place in the whole of another program's sheet, which reaches further than one here. */
function placeOf(reference: string): { col: number; row: number } | null {
	const [, letters, digits] = reference.match(/^([A-Z]{1,3})(\d{1,7})$/) ?? [];
	if (!letters) return null;
	const col = [...letters].reduce((sum, letter) => sum * 26 + letter.charCodeAt(0) - 64, 0) - 1;
	return { col, row: Number(digits) - 1 };
}

interface FilledCell extends CellEdit {
	result: Content['result'];
	look: string;
	/** Its content when its formula has to go. */
	value: string;
}

function readCells(sheet: XmlElement, styles: Styles): FilledCell[] {
	const cells: FilledCell[] = [];
	const shared = new Map<string, { formula: string; col: number; row: number }>();
	let row = -1;
	for (const line of elementsOf(elementAt(sheet, 'sheetData'), 'row')) {
		row = line.attributes.r ? Number(line.attributes.r) - 1 : row + 1;
		let col = -1;
		for (const cell of elementsOf(line, 'c')) {
			const place = cell.attributes.r ? placeOf(cell.attributes.r) : { col: col + 1, row };
			if (!place) throw new OfficeFileError('damaged');
			col = place.col;
			const { raw: value, look, result } = contentOf(cell, styles);
			const written = elementAt(cell, 'f');
			let formula = written && written.attributes.t !== 'array' ? textOfElement(written).trim() : '';
			const group = written?.attributes.t === 'shared' ? written.attributes.si : undefined;
			if (group !== undefined) {
				if (formula) shared.set(group, { formula, col, row });
				else {
					const first = shared.get(group);
					if (first) formula = copiedFormula(`=${first.formula}`, col - first.col, row - first.row).slice(1);
				}
			}
			if (value === '' && !written) continue;
			if (col >= MAX_SHEET_COLUMNS || row >= MAX_SHEET_ROWS) throw new OfficeFileError('too-large');
			cells.push({ col, row, raw: written ? `=${formula}` : value, look, result, value });
		}
	}
	return cells;
}

const isSame = (here: string | number | null, there: Content['result']) =>
	typeof here === 'number' && typeof there === 'number'
		? Math.abs(here - there) <= 1e-9 * Math.max(1, Math.abs(there))
		: String(here ?? '') === String(there ?? '');

const changesByItself = (formula: string) => /\bTODAY\s*\(/i.test(formula);

/** Formulas stay where they give the same result here. */
function withKnownFormulas(cells: readonly FilledCell[]): { edits: CellEdit[]; lost: number } {
	const raws = new Map(cells.map(({ col, row, raw }) => [cellLabel(col, row), raw]));
	const resultAt = createGridResolver((col, row) => raws.get(cellLabel(col, row)));
	let lost = 0;
	const edits = cells.map(({ col, row, raw, look, result, value }) => {
		if (!raw.startsWith('=')) return { col, row, raw, look };
		const here = isKnownFormula(raw) ? resultAt(col, row) : null;
		const works =
			here !== null && (result === null ? !isFormulaError(here) : isSame(here, result) || changesByItself(raw));
		if (works) return { col, row, raw, look };
		lost += 1;
		return { col, row, raw: value, look };
	});
	return { edits, lost };
}

/** A width is told in digits of the usual font, each about seven pixels wide. */
function readWidths(sheet: XmlElement): [col: number, width: number][] {
	return elementsOf(elementAt(sheet, 'cols'), 'col').flatMap(({ attributes }) => {
		const { min, max, width, hidden } = attributes;
		const pixels = Math.round(Number(width) * 7 + 5);
		if (!Number.isFinite(pixels) || hidden === '1') return [];
		const last = Math.min(Number(max), MAX_SHEET_COLUMNS);
		return Array.from({ length: Math.max(0, last - Number(min) + 1) }, (_, at): [number, number] => [
			Number(min) - 1 + at,
			Math.min(WIDEST_COLUMN, Math.max(NARROWEST_COLUMN, pixels)),
		]);
	});
}

function fixesFirstRow(sheet: XmlElement): boolean {
	const pane = elementAt(sheet, 'sheetViews', 'sheetView', 'pane')?.attributes;
	return pane?.ySplit === '1' && (pane.state === 'frozen' || pane.state === 'frozenSplit');
}

/** The sheets of an Excel workbook, as far as sheets here can hold them. Throws an `OfficeFileError`. */
export function readXlsx(content: Uint8Array): ReadWorkbook {
	const parts = unpackOfficeFile(content, (name) => PART.test(name));
	const part = (name: string) => {
		const text = parts.get(name) ?? parts.get(`/${name}`);
		return text === undefined ? undefined : readXml(text);
	};
	const workbook = part('xl/workbook.xml');
	if (!workbook) throw new OfficeFileError('damaged');
	const targets = new Map(
		elementsOf(part('xl/_rels/workbook.xml.rels'), 'Relationship').map(({ attributes }) => [
			attributes.Id,
			attributes.Target.startsWith('/') ? attributes.Target.slice(1) : `xl/${attributes.Target}`,
		]),
	);
	const styleAt = readStyles(part('xl/styles.xml'));
	const isFrom1904 = ['1', 'true'].includes(elementAt(workbook, 'workbookPr')?.attributes.date1904 ?? '');
	const styles: Styles = {
		at: ({ attributes }) => styleAt(Number(attributes.s ?? 0)),
		strings: elementsOf(part('xl/sharedStrings.xml'), 'si').map(richText),
		firstDay: isFrom1904 ? EPOCH_1904 : EPOCH_1900,
	};
	let formulasLost = 0;
	const sheets = elementsOf(elementAt(workbook, 'sheets'), 'sheet').flatMap((listed): NamedSheet[] => {
		const target = targets.get(attributeOf(listed, 'id') ?? '');
		const sheet = target?.includes('worksheets/') ? part(target) : undefined;
		if (!sheet) return [];
		const { edits, lost } = withKnownFormulas(readCells(sheet, styles));
		formulasLost += lost;
		const filled = emptySheet().with({ kind: 'cells', edits });
		const wide = readWidths(sheet).reduce((grid, [col, width]) => grid.with({ kind: 'width', col, width }), filled);
		return [
			{
				name: listed.attributes.name ?? '',
				grid: fixesFirstRow(sheet) ? wide.with({ kind: 'first-row', fixed: true }) : wide,
			},
		];
	});
	if (sheets.length === 0) throw new OfficeFileError('damaged');
	if (sheets.length > MOST_SHEETS) throw new OfficeFileError('too-large');
	if (sheets.length === 1 && USUAL_NAME.test(sheets[0].name)) sheets[0].name = '';
	return { sheets, formulasLost };
}
