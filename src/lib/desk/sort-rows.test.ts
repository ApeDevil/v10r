import { describe, expect, it } from 'vitest';
import { parseLiteral } from './formula.ts';
import { readsRange, type SortRequest, sortedRows } from './sort-rows.ts';

const table = [
	['Rent', '890', '=B1*2'],
	['Food', '312.40', '=B2*2'],
	['', '', ''],
	['Fun', 'some', '=$B$1'],
];

function sorted(by: number, descending = false) {
	const request: SortRequest = {
		top: 0,
		bottom: 3,
		lastColumn: 2,
		by,
		descending,
		cellAt: (col, row) => ({ raw: table[row][col], value: parseLiteral(table[row][col]), look: '' }),
		compareText: (a, b) => a.localeCompare(b),
	};
	const rows: string[][] = [[], [], [], []];
	for (const { col, row, raw } of sortedRows(request)) rows[row][col] = raw;
	return rows;
}

describe('sorted rows', () => {
	it('move as a whole, with formulas that go on reading their own row', () => {
		expect(sorted(1)).toEqual([
			['Food', '312.40', '=B1*2'],
			['Rent', '890', '=B2*2'],
			['Fun', 'some', '=$B$1'],
			['', '', ''],
		]);
	});

	it('leave empty cells at the end in both directions', () => {
		expect(sorted(0, true).map(([name]) => name)).toEqual(['Rent', 'Fun', 'Food', '']);
	});

	it('know a row that adds up others', () => {
		expect(readsRange('=SUM(B2:B5)')).toBe(true);
		expect(readsRange('=B2-C2')).toBe(false);
	});
});
