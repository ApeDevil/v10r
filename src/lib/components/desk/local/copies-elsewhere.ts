import { cellNotation } from '#lib/desk/cell-notation.ts';
import { writeXlsx } from '#lib/desk/office/write-xlsx.ts';
import { type NamedSheet, sheetsText } from '#lib/desk/sheet-file.ts';
import { sheetOfTable } from '#lib/desk/table-sheet.ts';
import { getLocale } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { startDownload } from '#lib/workspace/start-download.ts';
import { readStructured } from './structured-reading.ts';

function sheetsOf(name: string, content: string): readonly NamedSheet[] | null {
	const read = readStructured(name, content);
	if (read.as !== 'grid') return null;
	return read.sheets ?? [{ name: '', grid: sheetOfTable(read.grid, cellNotation(getLocale())) }];
}

export type CopyOutcome = 'done' | 'without-chart' | 'failed';

/** Starts the download of a workbook with the sheets of a spreadsheet or a table. */
export function downloadWorkbook(name: string, content: string, title: string): CopyOutcome {
	const sheets = sheetsOf(name, content);
	if (!sheets) return 'failed';
	startDownload(writeXlsx(sheets, m.workspace_sheet_tab({ number: 1 })), `${title}.xlsx`);
	return sheets.some(({ grid }) => grid.chart) ? 'without-chart' : 'done';
}

/** The stored text of a spreadsheet that holds a table, or null for one that cannot be read. */
export function spreadsheetText(name: string, content: string): string | null {
	const sheets = sheetsOf(name, content);
	return sheets && sheetsText(sheets);
}
