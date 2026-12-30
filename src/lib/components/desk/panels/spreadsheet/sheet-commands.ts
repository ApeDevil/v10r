import type { ContextMenuItem } from '#lib/components/composites/context-menu/types.ts';
import type { DropdownItem } from '#lib/components/composites/dropdown-menu/index.ts';
import { type CellLook, MOST_LOOK_DECIMALS, readLook } from '#lib/desk/cell-look.ts';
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
		{ separator: true },
		{ label: m.workspace_sheet_sort_up(), disabled, onclick: act(() => sheet.sortRows(false)) },
		{ label: m.workspace_sheet_sort_down(), disabled, onclick: act(() => sheet.sortRows(true)) },
		sheet.hiddenRows.size > 0
			? { label: m.workspace_sheet_all_rows(), onclick: act(sheet.showAllRows) }
			: { label: m.workspace_sheet_only_like(), disabled: !activeCell, onclick: act(sheet.showOnlyLikeActive) },
	];
}

const CURRENCIES = ['EUR', 'USD', 'GBP', 'CHF', 'RUB'];
const SAMPLE = 1234.5;

/** How the selected cells are shown, with an example of each number format as this person reads it. */
export function lookCommands(sheet: SpreadsheetState): DropdownItem[] {
	const { activeCell } = sheet;
	const disabled = sheet.readonly || !activeCell;
	const look = readLook(activeCell ? sheet.lookAt(activeCell.col, activeCell.row) : '');
	const change = (next: (before: CellLook) => CellLook) => () => {
		sheet.changeLook(next);
		sheet.takeFocus();
	};
	const cell = activeCell && sheet.getCell(activeCell.col, activeCell.row);
	const usual = look.unit === '%' ? 0 : look.unit ? 2 : (String(cell?.value ?? '').split('.')[1]?.length ?? 0);
	const shownDecimals = Math.min(look.decimals ?? usual, MOST_LOOK_DECIMALS);
	const decimals = (by: number) =>
		change((before) => ({ ...before, decimals: Math.min(MOST_LOOK_DECIMALS, Math.max(0, shownDecimals + by)) }));
	const unit = (chosen: string, sample: number): DropdownItem => ({
		label: sheet.notation.show('', sample, chosen === '%' ? 'percent' : `currency:${chosen}`),
		checked: look.unit === chosen,
		disabled,
		onclick: change((before) => ({ ...before, unit: chosen, decimals: null })),
	});
	return [
		{
			label: m.workspace_sheet_bold(),
			checked: look.bold,
			disabled,
			onclick: change((before) => ({ ...before, bold: !look.bold })),
		},
		{ separator: true },
		{
			label: m.workspace_sheet_plain(),
			checked: look.unit === null && look.decimals === null,
			disabled,
			onclick: change((before) => ({ ...before, unit: null, decimals: null })),
		},
		unit('%', 0.25),
		...CURRENCIES.map((currency) => unit(currency, SAMPLE)),
		{ separator: true },
		{ label: m.workspace_sheet_more_decimals(), disabled, onclick: decimals(1) },
		{ label: m.workspace_sheet_fewer_decimals(), disabled: disabled || shownDecimals === 0, onclick: decimals(-1) },
		...(sheet.keepsPage ? pageCommands(sheet) : []),
	];
}

function pageCommands(sheet: SpreadsheetState): DropdownItem[] {
	const disabled = sheet.readonly;
	return [
		{ separator: true },
		{
			label: m.workspace_sheet_fix_first_row(),
			checked: sheet.fixesFirstRow,
			disabled,
			onclick: () => sheet.fixFirstRow(!sheet.fixesFirstRow),
		},
		{ label: m.workspace_sheet_draw_bars(), disabled, onclick: () => sheet.drawSelection('bars') },
		{ label: m.workspace_sheet_draw_line(), disabled, onclick: () => sheet.drawSelection('line') },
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
