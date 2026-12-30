import { describe, expect, it } from 'vitest';
import { readCsvGrid } from './csv-grid.ts';
import type { GridDocument } from './grid-document.ts';
import { changedCells, withBothChanges } from './sheet-changes.ts';
import { readSheets } from './sheet-file.ts';
import type { SpreadsheetCells } from './spreadsheet-cells.ts';

function sheet(cells: SpreadsheetCells, columnMeta?: object): GridDocument {
	const grid = readSheets({ kind: 'desk-sheet', format: 1, cells, ...(columnMeta && { columnMeta }) })?.[0].grid;
	if (!grid) throw new Error('No sheet.');
	return grid;
}

function table(text: string): GridDocument {
	const grid = readCsvGrid(text);
	if (typeof grid === 'string') throw new Error(grid);
	return grid;
}

const base = sheet({ A1: { v: 'Rent' }, B1: { v: 900 }, B2: { v: 900, f: '=SUM(B1:B1)' } });

describe('two versions of a sheet', () => {
	it('names the cells that differ row by row, not results that follow from them', () => {
		const next = sheet({ C1: { v: 'new' }, B1: { v: 950 }, B2: { v: 950, f: '=SUM(B1:B1)' } });
		expect(changedCells(base, next)).toEqual([
			{ label: 'A1', col: 0, row: 0, before: 'Rent', raw: '' },
			{ label: 'B1', col: 1, row: 0, before: '900', raw: '950' },
			{ label: 'C1', col: 2, row: 0, before: '', raw: 'new' },
		]);
	});

	it('takes the changes of both where they touch different cells', () => {
		const mine = sheet({ A1: { v: 'Rent' }, B1: { v: 950 }, B2: { v: 950, f: '=SUM(B1:B1)' } }, { A: { width: 200 } });
		const theirs = sheet({ B1: { v: 900 }, B2: { v: 900, f: '=SUM(B1:B1)' }, C1: { v: 'paid' } });
		const both = withBothChanges(base, mine, theirs);
		expect(both && changedCells(base, both)).toMatchObject([
			{ label: 'A1', raw: '' },
			{ label: 'B1', raw: '950' },
			{ label: 'C1', raw: 'paid' },
		]);
		expect(both?.columnWidths).toEqual({ 0: 200 });
		expect(JSON.parse(both?.toText() ?? '').cells.B2.v).toBe(950);
	});

	it('leaves the choice to the person where both changed one cell', () => {
		const [mine, theirs] = [table('a;2'), table('a;3')];
		expect(withBothChanges(table('a;1'), mine, theirs)).toBeNull();
		expect(withBothChanges(table('a;1'), mine, table('b;2'))?.toText()).toBe('b;2');
	});
});
