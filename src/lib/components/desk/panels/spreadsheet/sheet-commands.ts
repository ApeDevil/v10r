import type { ContextMenuItem } from '#lib/components/composites/context-menu/types.ts';
import { NARROWEST_COLUMN, WIDEST_COLUMN } from '#lib/desk/column-widths.ts';
import * as m from '#lib/paraglide/messages.js';
import type { SpreadsheetState } from './spreadsheet.state.svelte.ts';

export const USUAL_COLUMN_WIDTH = 80;
const WIDTH_STEP = 40;

export const allowedWidth = (width: number) => Math.round(Math.min(WIDEST_COLUMN, Math.max(NARROWEST_COLUMN, width)));

/** What can be done with the rows and columns of the selection. */
export function lineCommands(sheet: SpreadsheetState): ContextMenuItem[] {
	const { activeCell, area } = sheet;
	const disabled = sheet.readonly || !activeCell;
	const spansAllRows = area?.top === 0 && area.bottom === sheet.rows - 1;
	const spansAllColumns = area?.left === 0 && area.right === sheet.cols - 1;
	const act = (run: () => void) => () => {
		run();
		sheet.takeFocus();
	};
	const widen = (by: number) =>
		act(() => {
			if (!activeCell) return;
			const { col } = activeCell;
			sheet.setColumnWidth(col, allowedWidth((sheet.widthOf(col) ?? USUAL_COLUMN_WIDTH) + by));
		});
	return [
		{
			label: m.workspace_sheet_row_above(),
			icon: 'i-lucide-arrow-up',
			disabled: disabled || spansAllRows,
			onclick: act(() => sheet.insertLines('row', 'before')),
		},
		{
			label: m.workspace_sheet_row_below(),
			icon: 'i-lucide-arrow-down',
			disabled: disabled || spansAllRows,
			onclick: act(() => sheet.insertLines('row', 'after')),
		},
		{
			label: m.workspace_sheet_delete_rows(),
			icon: 'i-lucide-trash-2',
			disabled: disabled || spansAllRows,
			onclick: act(() => sheet.deleteLines('row')),
		},
		{ separator: true },
		{
			label: m.workspace_sheet_column_before(),
			icon: 'i-lucide-arrow-left',
			disabled: disabled || spansAllColumns,
			onclick: act(() => sheet.insertLines('column', 'before')),
		},
		{
			label: m.workspace_sheet_column_after(),
			icon: 'i-lucide-arrow-right',
			disabled: disabled || spansAllColumns,
			onclick: act(() => sheet.insertLines('column', 'after')),
		},
		{
			label: m.workspace_sheet_delete_columns(),
			icon: 'i-lucide-trash-2',
			disabled: disabled || spansAllColumns,
			onclick: act(() => sheet.deleteLines('column')),
		},
		{ separator: true },
		{ label: m.workspace_sheet_wider(), disabled, onclick: widen(WIDTH_STEP) },
		{ label: m.workspace_sheet_narrower(), disabled, onclick: widen(-WIDTH_STEP) },
		{
			label: m.workspace_sheet_standard_width(),
			disabled,
			onclick: act(() => {
				if (activeCell) sheet.setColumnWidth(activeCell.col, undefined);
			}),
		},
	];
}

/** The commands of a selected cell, clipboard first. */
export function cellCommands(sheet: SpreadsheetState): ContextMenuItem[] {
	const disabled = sheet.readonly || !sheet.activeCell;
	const copy = (cut: boolean) => async () => {
		const text = sheet.copySelection(cut);
		sheet.takeFocus();
		if (text === null) return;
		try {
			await navigator.clipboard.writeText(text);
		} catch {
			if (cut) sheet.undo();
			sheet.refuse('clipboard');
		}
	};
	const paste = async () => {
		sheet.takeFocus();
		try {
			sheet.paste(await navigator.clipboard.readText());
		} catch {
			sheet.refuse('clipboard');
		}
	};
	return [
		{ label: m.workspace_sheet_cut(), icon: 'i-lucide-scissors', disabled, onclick: copy(true) },
		{ label: m.workspace_sheet_copy(), icon: 'i-lucide-copy', disabled: !sheet.activeCell, onclick: copy(false) },
		{ label: m.workspace_sheet_paste(), icon: 'i-lucide-clipboard-paste', disabled, onclick: paste },
		{ separator: true },
		...lineCommands(sheet),
	];
}
