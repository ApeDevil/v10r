import { describe, expect, it } from 'vitest';
import { looksLikeFormula, readCsvGrid, readFields } from './csv-grid.ts';
import type { GridChange, GridDocument } from './grid-document.ts';

const cellChange = (col: number, row: number, raw: string): GridChange => ({
	kind: 'cells',
	edits: [{ col, row, raw }],
});

function grid(text: string): GridDocument {
	const read = readCsvGrid(text);
	if (typeof read === 'string') throw new Error(read);
	return read;
}

const cellsOf = (text: string) =>
	Object.fromEntries(Object.entries(grid(text).cells).map(([label, { v }]) => [label, v]));

const FILES: Record<string, string> = {
	'an empty file': '',
	'one empty line': '\n',
	'no line break at the end': 'a,b\n1,2',
	'Windows line breaks': 'a,b\r\n1,2\r\n',
	'mixed line breaks': 'a,b\r\n1,2\n3,4\r5,6',
	'a byte order mark': '\uFEFFa;b\r\n1;2\r\n',
	'needless quotes': '"a","b"\n"1",2\n',
	'quoted separators, quotes and line breaks': 'a,b\n"x, ""y""","line\r\nbreak"\n',
	'semicolons with decimal commas': 'Preis;Maß\n1,50;2,75\n',
	tabs: 'a\tb\n1,5\t2;5\n',
	'rows of different length': 'a,b,c\n1\n\n1,2,3,4\n,,\n',
	'spaces that belong to the text': ' a , b\n  1,2  \n',
	Unicode: 'Größe,日本語,العربية,👩‍👩‍👧\ne\u0301,é,\u200B,\u00A0\n',
	'text that looks like numbers, dates or formulas': '007,1E5,12345678901234567890,2026-01-02,=1+1,TRUE\n',
	'a quotation mark inside a plain field': 'Pipe 5" wide,b\n',
};

describe('a CSV file', () => {
	it.each(Object.entries(FILES))('comes back byte for byte: %s', (_, text) => {
		expect(grid(text).toText()).toBe(text);
	});

	it.each(Object.entries(FILES))('changes in one field only, and back again: %s', (_, text) => {
		const opened = grid(text);
		for (const [label, { v }] of Object.entries(opened.cells)) {
			const [col, row] = [label.charCodeAt(0) - 65, Number(label.slice(1)) - 1];
			const changed = opened.with(cellChange(col, row, 'new'));
			expect(grid(changed.toText()).cells).toEqual({ ...opened.cells, [label]: { v: 'new' } });
			expect(changed.with(cellChange(col, row, String(v))).toText()).toBe(text);
		}
	});

	it('shows the characters of every field', () => {
		expect(cellsOf(FILES['text that looks like numbers, dates or formulas'])).toEqual({
			A1: '007',
			B1: '1E5',
			C1: '12345678901234567890',
			D1: '2026-01-02',
			E1: '=1+1',
			F1: 'TRUE',
		});
		expect(cellsOf(FILES['semicolons with decimal commas'])).toEqual({
			A1: 'Preis',
			B1: 'Maß',
			A2: '1,50',
			B2: '2,75',
		});
		expect(cellsOf('a;1,5\n')).toEqual({ A1: 'a', B1: '1,5' });
		expect(cellsOf('"a;b;c",d\n1,2\n')).toEqual({ A1: 'a;b;c', B1: 'd', A2: '1', B2: '2' });
	});

	it('quotes what needs it and leaves the neighbours alone', () => {
		const text = '"a",b\r\n1,2\r\n';
		expect(
			grid(text)
				.with(cellChange(1, 1, 'x, "y"'))
				.toText(),
		).toBe('"a",b\r\n1,"x, ""y"""\r\n');
		expect(
			grid(text)
				.with(cellChange(0, 0, 'z'))
				.toText(),
		).toBe('"z",b\r\n1,2\r\n');
		expect(
			grid(text)
				.with(cellChange(1, 0, 'x\ny'))
				.toText(),
		).toBe('"a","x\ny"\r\n1,2\r\n');
	});

	it('keeps the line break a field had, whatever the browser turned it into', () => {
		expect(
			grid('"a\r\nb",c\r\n')
				.with(cellChange(0, 0, 'a\nb!'))
				.toText(),
		).toBe('"a\r\nb!",c\r\n');
	});

	it('grows to a cell outside, in the way the file is written', () => {
		expect(
			grid('')
				.with(cellChange(1, 0, 'x'))
				.toText(),
		).toBe(',x\n');
		expect(
			grid('a;b\r\n')
				.with(cellChange(2, 2, 'x'))
				.toText(),
		).toBe('a;b\r\n\r\n;;x\r\n');
		expect(
			grid('a,b\r\n1,2')
				.with(cellChange(0, 2, 'x'))
				.toText(),
		).toBe('a,b\r\n1,2\r\nx');
		expect(
			grid('a,b')
				.with(cellChange(4, 9, ''))
				.toText(),
		).toBe('a,b');
	});

	it('gives the file its old characters back when a row or column is removed again', () => {
		const text = '"a";b;c\r\n1;"2";3\r\n\r\n4;5\r\n';
		for (const axis of ['row', 'column'] as const) {
			const lines = { axis, at: 1, count: 2 };
			const grown = grid(text).with({ kind: 'lines', lines: { ...lines, kind: 'insert' } });
			expect(grown.toText()).not.toBe(text);
			expect(grown.with({ kind: 'lines', lines: { ...lines, kind: 'delete' } }).toText()).toBe(text);
		}
	});

	it('adds and removes rows and columns in the way the file is written', () => {
		const lines = (text: string, kind: 'insert' | 'delete', axis: 'row' | 'column', at: number) =>
			grid(text)
				.with({ kind: 'lines', lines: { kind, axis, at, count: 1 } })
				.toText();
		expect(lines('a;b\r\n1;2', 'insert', 'row', 1)).toBe('a;b\r\n;\r\n1;2');
		expect(lines('a;b\r\n1;2', 'delete', 'row', 1)).toBe('a;b');
		expect(lines('a;b\n1\n', 'insert', 'column', 1)).toBe('a;;b\n1\n');
		expect(lines('a;b\n1\n', 'delete', 'column', 0)).toBe('b\n\n');
		expect(lines('a;b\n', 'insert', 'row', 7)).toBe('a;b\n');
	});

	it('keeps old quotes with a field that moved', () => {
		const moved = grid('"a"\n"b"\n').with({ kind: 'lines', lines: { kind: 'delete', axis: 'row', at: 0, count: 1 } });
		expect(
			moved
				.with(cellChange(0, 0, 'x'))
				.with(cellChange(0, 0, 'b'))
				.toText(),
		).toBe('"b"\n');
	});

	it('reads the table another program copied', () => {
		expect(readFields('a\t1,50\r\n"two\nlines"\t"say ""x"""\r\n', '\t')).toEqual([
			['a', '1,50'],
			['two\nlines', 'say "x"'],
		]);
	});

	it('is refused where a table would guess', () => {
		expect(readCsvGrid('a,"b\n1,2\n')).toBe('broken');
		expect(readCsvGrid('"a"b,c\n')).toBe('broken');
		expect(readCsvGrid(','.repeat(26))).toBe('too-large');
		expect(readCsvGrid('a\n'.repeat(1001))).toBe('too-large');
		expect(typeof readCsvGrid(`${','.repeat(25)}\n`.repeat(1000))).toBe('object');
	});

	it('names the cells that a spreadsheet program may run', () => {
		expect(['=1+1', '@SUM(A1)', '+cmd', '-cmd', '\t=1'].every(looksLikeFormula)).toBe(true);
		expect(['-5', '+1,50', '-', 'a=b', ''].some(looksLikeFormula)).toBe(false);
	});
});
