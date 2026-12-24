import { describe, expect, it } from 'vitest';
import writeExcelFile from 'write-excel-file/universal';
import { plainDigits, readWorkbookTable, writeWorkbook } from './sheet-workbook';

describe('plainDigits', () => {
	it.each([
		['4.006381333931E12', '4006381333931'],
		['1001.0', '1001'],
		['1.0E7', '10000000'],
		['8.5E-4', '0.00085'],
		['-12.50', '-12.5'],
		['0.0', '0'],
		['0.4', '0.4'],
		['4006381333931', '4006381333931'],
		['#N/A', '#N/A'],
	])('writes the stored number %s out as %s', (stored, plain) => {
		expect(plainDigits(stored)).toBe(plain);
	});
});

describe('xlsx round trip', () => {
	it('keeps digit strings as written: leading zeros, long GTINs, 1E5', async () => {
		const table = [
			['sku', 'gtin', 'size'],
			['1E5', '0012345678905', '08'],
		];
		const bytes = await writeWorkbook([{ name: 'products', table }]);
		expect(await readWorkbookTable(bytes.buffer as ArrayBuffer)).toEqual(table);
	});

	it('reads a numeric cell as its stored digits, not through a float', async () => {
		const blob = await writeExcelFile([['gtin'], [4006381333931]]).toBlob();
		expect(await readWorkbookTable(await blob.arrayBuffer())).toEqual([['gtin'], ['4006381333931']]);
	});

	it('writes several sheets and reads one by name', async () => {
		const bytes = await writeWorkbook([
			{ name: 'products', table: [['sku'], ['A-1']] },
			{ name: 'issues', table: [['line'], ['2']] },
		]);
		expect(await readWorkbookTable(bytes.buffer as ArrayBuffer, 'issues')).toEqual([['line'], ['2']]);
	});
});
