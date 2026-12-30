import { describe, expect, it } from 'vitest';
import type { GridChange, GridDocument } from './grid-document.ts';
import { emptySheet, readSheets, sheetsText } from './sheet-file.ts';
import { recalculateCells, type SpreadsheetCells } from './spreadsheet-cells.ts';

const file = (cells: unknown, more = {}) => ({ kind: 'desk-sheet', format: 1, cells, ...more });

const cellChange = (col: number, row: number, raw: string): GridChange => ({
	kind: 'cells',
	edits: [{ col, row, raw }],
});

function sheet(cells: SpreadsheetCells, more = {}): GridDocument {
	const read = readSheets(file(cells, more));
	if (!read) throw new Error('refused');
	return read[0].grid;
}

const written = (grid: GridDocument) => JSON.parse(grid.toText());

const CELLS: SpreadsheetCells = {
	A1: { v: 'Größe 👩‍👩‍👧 "x"\n' },
	B1: { v: 1.5, t: 'currency' },
	A2: { v: '007' },
	B2: { v: '12345678901234567890' },
	C2: { v: '8' },
	A10: { v: 6, f: '=SUM(B1:B1)' },
	Z1000: { v: '#1 pick' },
};

describe('a sheet file', () => {
	it('keeps types, formats and column settings that were not touched', () => {
		const columnMeta = { A: { width: 120 } };
		const opened = sheet(CELLS, { columnMeta });
		expect(written(opened)).toEqual(file({ ...CELLS, A10: { v: 1.5, f: '=SUM(B1:B1)' } }, { columnMeta }));
		expect(written(opened.with(cellChange(3, 0, 'x')))).toEqual(
			file({ ...CELLS, A10: { v: 1.5, f: '=SUM(B1:B1)' }, D1: { v: 'x' } }, { columnMeta }),
		);
	});

	it('writes the same text for the same cells, one cell per line in reading order', () => {
		const text = sheet({ B2: { v: 2 }, A10: { v: 3 }, A2: { v: 1 } }).toText();
		expect(text).toBe(
			'{\n\t"kind": "desk-sheet",\n\t"format": 1,\n\t"cells": {\n\t\t"A2": {"v":1},\n\t\t"B2": {"v":2},\n\t\t"A10": {"v":3}\n\t}\n}\n',
		);
		expect(readSheets(JSON.parse(text))?.[0].grid.toText()).toBe(text);
	});

	it.each([
		['12', 12],
		['-1.5', -1.5],
		['007', '007'],
		['1.50', '1.50'],
		['1E5', '1E5'],
		['12345678901234567890', '12345678901234567890'],
		['-0', '-0'],
		['1e999', '1e999'],
		['TRUE', 'TRUE'],
	])('stores typed %s without losing a character', (raw, v) => {
		expect(written(sheet({}).with(cellChange(0, 0, raw))).cells).toEqual({ A1: { v } });
	});

	it('stores the formula with the value the account Desk would store', () => {
		const changed = sheet({ A1: { v: 2 }, B1: { v: 3, f: '=SUM(A1:A2)' } }).with(cellChange(0, 1, '40'));
		expect(written(changed).cells).toEqual(
			recalculateCells({ A1: { v: 2 }, B1: { v: 0, f: '=SUM(A1:A2)' }, A2: { v: 40 } }),
		);
		const circle = changed.with(cellChange(0, 0, '=B1'));
		expect(written(circle).cells.B1).toEqual({ v: '#CIRC!', f: '=SUM(A1:A2)' });
		expect(written(circle.with(cellChange(0, 0, '2')))).toEqual(written(changed));
	});

	it('gives a cell its stored form back when the old text returns, and drops a cleared one', () => {
		const opened = sheet({ A1: { v: '8', t: 'text' } });
		expect(
			opened
				.with(cellChange(0, 0, '9'))
				.with(cellChange(0, 0, '8'))
				.toText(),
		).toBe(opened.toText());
		expect(written(opened.with(cellChange(0, 0, ''))).cells).toEqual({});
	});

	it('moves cells, formulas and column settings with their rows and columns', () => {
		const opened = sheet(
			{ A1: { v: 1 }, A2: { v: '2.50' }, B3: { v: 0, f: '=SUM(A1:A2)*$A$2' } },
			{ columnMeta: { B: { width: 120 } } },
		);
		const grown = opened.with({ kind: 'lines', lines: { kind: 'insert', axis: 'row', at: 1, count: 1 } });
		expect(written(grown).cells).toEqual({ A1: { v: 1 }, A3: { v: '2.50' }, B4: { v: 8.75, f: '=SUM(A1:A3)*$A$3' } });
		expect(grown.with({ kind: 'lines', lines: { kind: 'delete', axis: 'row', at: 1, count: 1 } }).toText()).toBe(
			opened.toText(),
		);
		const wider = opened.with({ kind: 'lines', lines: { kind: 'insert', axis: 'column', at: 0, count: 2 } });
		expect(wider.columnWidths).toEqual({ 3: 120 });
		expect(written(wider)).toMatchObject({
			columnMeta: { D: { width: 120 } },
			cells: { D3: { f: '=SUM(C1:C2)*$C$2' } },
		});
	});

	it('keeps a chosen column width beside other settings', () => {
		const opened = sheet({}, { columnMeta: { A: { note: 'x' } } });
		const wide = opened.with({ kind: 'width', col: 0, width: 200 });
		expect(written(wide).columnMeta).toEqual({ A: { note: 'x', width: 200 } });
		expect(wide.with({ kind: 'width', col: 0, width: undefined }).toText()).toBe(opened.toText());
	});

	it.each([
		['another kind', { ...file({}), kind: 'sheet' }],
		['a newer format', { ...file({}), format: 3 }],
		['a file without a sheet', { kind: 'desk-sheet', format: 2, sheets: [] }],
		[
			'a drawing of cells that do not exist',
			{ kind: 'desk-sheet', format: 2, sheets: [{ name: '', cells: {}, chart: { kind: 'bars', range: 'A1:AB2' } }] },
		],
		['an unknown entry', file({}, { charts: [] })],
		['an unknown cell entry', file({ A1: { v: 1, note: 'x' } })],
		['a cell outside the sheet', file({ AA1: { v: 1 } })],
		['a second spelling of a cell', file({ a1: { v: 1 } })],
		['a truth value', file({ A1: { v: true } })],
		['a formula that is none', file({ A1: { v: 1, f: 'SUM(A1)' } })],
		['a key that reaches the prototype', JSON.parse('{"kind":"desk-sheet","format":1,"cells":{"__proto__":{"v":1}}}')],
	])('refuses %s whole', (_, value) => {
		expect(readSheets(value)).toBeNull();
	});

	it('looks as chosen, and keeps the look of a cell that gets other content', () => {
		const look = (words: string): GridChange => ({ kind: 'cells', edits: [{ col: 0, row: 0, raw: '2', look: words }] });
		const bold = sheet({ A1: { v: 2 } }).with(look('bold'));
		expect(written(bold).cells).toEqual({ A1: { v: 2, t: 'bold' } });
		expect(written(bold.with(cellChange(0, 0, '3'))).cells).toEqual({ A1: { v: 3, t: 'bold' } });
		expect(written(bold.with(look(''))).cells).toEqual({ A1: { v: 2 } });
		const empty = sheet({}).with({ kind: 'cells', edits: [{ col: 1, row: 0, raw: '', look: 'percent' }] });
		expect(written(empty.with(cellChange(1, 0, '0.5'))).cells).toEqual({ B1: { v: 0.5, t: 'percent' } });
	});

	it('stays in the first format until a file needs more, and gets everything back from the second', () => {
		const plain = sheet({ A1: { v: 1 } });
		expect(written(plain).format).toBe(1);
		const fixed = plain.with({ kind: 'first-row', fixed: true });
		const drawn = fixed.with({ kind: 'chart', chart: { kind: 'bars', range: 'A1:B3' } });
		const longer = drawn.with({ kind: 'lines', lines: { kind: 'insert', axis: 'row', at: 1, count: 2 } });
		const text = sheetsText([
			{ name: 'January', grid: longer },
			{ name: 'February', grid: emptySheet() },
		]);
		const read = readSheets(JSON.parse(text));
		expect(read?.map(({ name }) => name)).toEqual(['January', 'February']);
		expect(read?.[0].grid).toMatchObject({ fixesFirstRow: true, chart: { kind: 'bars', range: 'A1:B5' } });
		expect(read && sheetsText(read)).toBe(text);
		expect(written(fixed.with({ kind: 'first-row', fixed: false })).format).toBe(1);
	});
});
