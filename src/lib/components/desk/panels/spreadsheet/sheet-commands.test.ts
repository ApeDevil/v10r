import { afterEach, expect, it, vi } from 'vitest';
import * as m from '#lib/paraglide/messages.js';
import { cellCommands } from './sheet-commands.ts';
import { createSpreadsheetState, type SpreadsheetState } from './spreadsheet.state.svelte.ts';

const command = (sheet: SpreadsheetState, label: string) => {
	const found = cellCommands(sheet).find((item) => 'label' in item && item.label === label);
	if (!found || !('label' in found)) throw new Error(label);
	return found;
};

afterEach(() => vi.unstubAllGlobals());

it('never offers to delete every row because a whole column is selected', () => {
	const sheet = createSpreadsheetState();
	sheet.selectLine('column', 1);
	expect(command(sheet, m.workspace_sheet_delete_rows()).disabled).toBe(true);
	expect(command(sheet, m.workspace_sheet_delete_columns()).disabled).toBe(false);
});

it('leaves the cells where they are when the browser keeps the clipboard shut', async () => {
	const sheet = createSpreadsheetState();
	sheet.fromJSON({ A1: { v: 1 } });
	sheet.select(0, 0);
	vi.stubGlobal('navigator', { clipboard: { writeText: () => Promise.reject(new Error('blocked')) } });
	await command(sheet, m.workspace_sheet_cut()).onclick?.();
	expect(sheet.toJSON()).toEqual({ A1: { v: 1 } });
	expect(sheet.refusal).toBe('clipboard');
});
