import { describe, expect, it } from 'vitest';
import type { CellValue } from './formula.ts';
import { chartAfterLines, chartSeries } from './sheet-chart.ts';

const table: CellValue[][] = [
	['What', 'Note', 'Paid'],
	['Rent', 'monthly', 890],
	['Food', '', 312.4],
	['Later', 'nothing yet', null],
];
const valueAt = (col: number, row: number) => table[row]?.[col] ?? null;

describe('the drawing of cells', () => {
	it('names each amount with the first column and itself with the heading', () => {
		expect(chartSeries('A1:C4', valueAt)).toEqual({
			title: 'Paid',
			points: [
				{ name: 'Rent', value: 890 },
				{ name: 'Food', value: 312.4 },
			],
		});
	});

	it('counts the rows where nothing names them, and draws nothing without numbers', () => {
		expect(chartSeries('C2:C3', valueAt)).toEqual({
			title: '',
			points: [
				{ name: '2', value: 890 },
				{ name: '3', value: 312.4 },
			],
		});
		expect(chartSeries('A1:B4', valueAt)).toBeNull();
	});

	it('goes when its cells are deleted', () => {
		const lines = { kind: 'delete', axis: 'row', at: 0, count: 4 } as const;
		expect(chartAfterLines({ kind: 'line', range: 'A1:C4' }, lines)).toBeUndefined();
	});
});
