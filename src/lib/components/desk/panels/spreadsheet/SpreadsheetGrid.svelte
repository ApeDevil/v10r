<script lang="ts">
import { flushSync, tick } from 'svelte';
import { MediaQuery } from 'svelte/reactivity';
import ContextMenu from '#lib/components/composites/context-menu/ContextMenu.svelte';
import { isDay } from '#lib/desk/cell-literal.ts';
import { readLook } from '#lib/desk/cell-look.ts';
import { type CellValue, cellLabel } from '#lib/desk/formula.ts';
import * as m from '#lib/paraglide/messages.js';
import { allowedWidth, cellCommands, USUAL_COLUMN_WIDTH } from './sheet-commands.ts';
import { remarkText } from './sheet-remarks.ts';
import type { SpreadsheetCell, SpreadsheetState } from './spreadsheet.state.svelte';

interface Props {
	sheet: SpreadsheetState;
}

let { sheet }: Props = $props();

// Coarse pointers have no reliable dblclick — a second tap on the selected
// cell enters edit mode instead.
const coarsePointer = new MediaQuery('(pointer: coarse)', false);

let gridEl: HTMLTableElement;
let typingField: HTMLTextAreaElement | undefined = $state();

/** The one cell that takes the keyboard: the active one, or the first while none is. */
const keyboardCell = $derived(sheet.activeCell ?? { col: 0, row: 0 });
/** A selected cell is a text field in waiting, except where a text field would open the keyboard of a phone. */
const awaitsText = $derived(sheet.editing || !coarsePointer.current);

const keyboardHolder = () => (awaitsText ? typingField : gridEl.querySelector<HTMLElement>('td[tabindex="0"]'));

async function takeFocus() {
	await tick();
	keyboardHolder()?.focus();
}

$effect.pre(() => {
	void keyboardCell;
	void awaitsText;
	// An edit started in the formula bar keeps its focus there.
	if (gridEl?.contains(document.activeElement)) void takeFocus();
});

$effect(() => {
	// A menu gives the focus back to its button while it closes, so the grid takes it afterwards.
	sheet.onTakeFocus(() => setTimeout(takeFocus));
	return () => sheet.onTakeFocus(undefined);
});

/** The column being dragged wider or narrower. The sheet learns the width when the drag ends. */
let dragged = $state<{ col: number; width: number } | null>(null);

const widthOf = (col: number) => {
	const width = dragged?.col === col ? dragged.width : sheet.widthOf(col);
	return width === undefined ? undefined : `${width}px`;
};

const isAmount = (value: CellValue) => typeof value === 'number' || (typeof value === 'string' && isDay(value));

function startResizing(col: number, event: PointerEvent & { currentTarget: HTMLElement }) {
	if (sheet.readonly) return;
	event.preventDefault();
	const handle = event.currentTarget;
	const { pageX } = event;
	const before = handle.parentElement?.offsetWidth ?? USUAL_COLUMN_WIDTH;
	handle.setPointerCapture(event.pointerId);
	handle.onpointermove = (move) => {
		dragged = { col, width: allowedWidth(before + move.pageX - pageX) };
	};
	handle.onlostpointercapture = () => {
		handle.onpointermove = handle.onlostpointercapture = null;
		if (dragged) sheet.setColumnWidth(col, dragged.width);
		dragged = null;
	};
}

/** The cell under a pointer event: its row and column headers come first in the table. */
function cellAt(target: EventTarget | null) {
	const cell = target instanceof Element ? target.closest<HTMLTableCellElement>('td[role="gridcell"]') : null;
	const row = cell?.closest('tr')?.dataset.row;
	return cell && row ? { col: cell.cellIndex - 1, row: Number(row) } : null;
}

const isTypingIn = (target: EventTarget | null) => target instanceof HTMLTextAreaElement;

let pressPointed = false;

/** Puts the cell into the formula being typed, here or in the formula bar. */
function pointAt({ col, row }: { col: number; row: number }, extend: boolean): boolean {
	const field = document.activeElement;
	if (!sheet.editing || !(field instanceof HTMLTextAreaElement)) return false;
	const behind = sheet.pointAt(col, row, { start: field.selectionStart, end: field.selectionEnd }, extend);
	if (behind === null) return false;
	void tick().then(() => field.setSelectionRange(behind, behind));
	return true;
}

function handlePress(event: MouseEvent) {
	pressPointed = false;
	const cell = cellAt(event.target);
	if (!cell || event.button !== 0 || isTypingIn(event.target)) return;
	if (pointAt(cell, event.shiftKey)) {
		pressPointed = true;
		event.preventDefault();
	} else if (!coarsePointer.current) {
		event.preventDefault();
		sheet.select(cell.col, cell.row, event.shiftKey);
		void takeFocus();
	}
}

function handleDrag(event: PointerEvent) {
	if (event.buttons !== 1 || event.pointerType !== 'mouse' || dragged) return;
	const cell = cellAt(event.target);
	if (cell && pressPointed && !sheet.isPointedAt(cell.col, cell.row)) pointAt(cell, true);
	if (sheet.editing) return;
	const { activeCell, selectionRange } = sheet;
	if (!cell || !activeCell) return;
	const end = selectionRange ? { col: selectionRange.endCol, row: selectionRange.endRow } : activeCell;
	if (cell.col !== end.col || cell.row !== end.row) sheet.select(cell.col, cell.row, true);
}

/** A right click outside the selection is about the cell under it. */
function handleMenu(event: MouseEvent) {
	const cell = cellAt(event.target);
	if (cell && !sheet.isInSelection(cell.col, cell.row)) sheet.select(cell.col, cell.row);
}

function handleCellClick(col: number, row: number, event: MouseEvent) {
	if (!coarsePointer.current || pressPointed || isTypingIn(event.target)) return;
	if (!event.shiftKey && !sheet.editing && sheet.isActiveCell(col, row)) void startEditing();
	else sheet.select(col, row, event.shiftKey);
	void takeFocus();
}

/** The first character arrives like every other, so each keyboard and each input method works. */
function handleTyping(event: Event & { currentTarget: HTMLTextAreaElement }) {
	const { value } = event.currentTarget;
	if (!sheet.activeCell) sheet.select(0, 0);
	if (!sheet.editing) sheet.startEditing();
	sheet.editValue = value;
}

/** An editor that opens with text starts behind its last character. */
async function startEditing() {
	sheet.startEditing();
	await tick();
	typingField?.focus();
	typingField?.setSelectionRange(typingField.value.length, typingField.value.length);
}

function handleCopy(event: ClipboardEvent, cut = false) {
	if (sheet.editing || !event.clipboardData || (cut && sheet.readonly)) return;
	const text = sheet.copySelection(cut);
	if (text === null) return;
	event.preventDefault();
	event.clipboardData.setData('text/plain', text);
}

function handlePaste(event: ClipboardEvent) {
	if (sheet.editing || !event.clipboardData) return;
	event.preventDefault();
	sheet.paste(event.clipboardData.getData('text/plain'));
}

/** Undo, redo and select all. True when the key was one of them. */
function handleCommandKey(event: KeyboardEvent): boolean {
	const key = event.key.toLowerCase();
	if (key === 'z') (event.shiftKey ? sheet.redo : sheet.undo)();
	else if (key === 'y') sheet.redo();
	else if (key === 'a') sheet.selectFilled();
	else return false;
	event.preventDefault();
	return true;
}

function handleCellDblClick(col: number, row: number, event: MouseEvent) {
	if (sheet.isPointing || isTypingIn(event.target)) return;
	sheet.select(col, row);
	void startEditing();
}

const ARROWS: Record<string, [number, number]> = {
	ArrowUp: [0, -1],
	ArrowDown: [0, 1],
	ArrowLeft: [-1, 0],
	ArrowRight: [1, 0],
};

function handleGridKeydown(event: KeyboardEvent) {
	if (event.isComposing) return;
	if (sheet.editing) {
		if (event.key === 'Enter' && event.shiftKey && sheet.reading === 'text') return;
		if (event.key === 'Enter') sheet.moveSelection(0, 1);
		else if (event.key === 'Escape') sheet.cancelEdit();
		else if (event.key !== 'Tab') return;
		if (event.key !== 'Tab') event.preventDefault();
		if (event.key !== 'Tab') return;
	}

	if ((event.ctrlKey || event.metaKey) && !event.altKey && handleCommandKey(event)) return;
	const arrow = ARROWS[event.key];
	if (arrow) {
		event.preventDefault();
		(event.shiftKey ? sheet.extendSelection : sheet.moveSelection)(...arrow);
		return;
	}

	switch (event.key) {
		case 'Enter':
		case 'F2':
			event.preventDefault();
			void startEditing();
			break;
		case 'Delete':
		case 'Backspace':
			event.preventDefault();
			sheet.clearSelection();
			break;
		case 'Tab': {
			const step = event.shiftKey ? -1 : 1;
			// Past the first or last column Tab leaves the grid: it must never hold the keyboard.
			const col = (sheet.activeCell?.col ?? -1) + step;
			if (!sheet.activeCell || col < 0 || col >= sheet.cols) return;
			event.preventDefault();
			sheet.moveSelection(step, 0);
			break;
		}
		default:
			// With the field in place before the key's own action, the browser puts the character into it.
			if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !isTypingIn(event.target)) {
				flushSync(() => {
					sheet.startEditing();
					sheet.editValue = '';
				});
				typingField?.focus();
			}
	}
}

const shownIn = (cell: SpreadsheetCell, look: string) =>
	cell.error ?? (sheet.reading === 'text' ? cell.raw : sheet.notation.show(cell.raw, cell.value, look));

const shownRows = $derived(
	Array.from({ length: sheet.rows }, (_, row) => row).filter((row) => !sheet.hiddenRows.has(row)),
);

/** What a screen reader says when the keyboard reaches a cell. */
const spokenCell = $derived.by(() => {
	const { col, row } = keyboardCell;
	const cell = sheet.cells.get(`${col},${row}`);
	const label = cellLabel(col, row);
	return cell && !sheet.editing ? `${label} ${shownIn(cell, sheet.lookAt(col, row))}` : label;
});
</script>

<ContextMenu items={cellCommands(sheet)}>
	{#snippet trigger({ props })}
		<div {...props} class="sheet-grid-area">
			<div class="sheet-grid-wrap">
				<table
					class="sheet-grid"
					role="grid"
					tabindex="-1"
					aria-label={m.workspace_sheet_name()}
					aria-multiselectable="true"
					aria-readonly={sheet.readonly}
					bind:this={gridEl}
					onfocusin={() => { if (!sheet.activeCell) sheet.select(0, 0); }}
					onkeydown={handleGridKeydown}
					onmousedown={handlePress}
					onpointermove={handleDrag}
					oncontextmenu={handleMenu}
					oncopy={(event) => handleCopy(event)}
					oncut={(event) => handleCopy(event, true)}
					onpaste={handlePaste}
				>
					<thead>
						<tr>
							<td class="sheet-row-header"></td>
							{#each { length: sheet.cols } as _, c}
								<th
									scope="col"
									class:sheet-col-selected={sheet.activeCell?.col === c}
									style:width={widthOf(c)}
									style:min-width={widthOf(c)}
									style:max-width={widthOf(c)}
									onclick={(event) => sheet.selectLine('column', c, event.shiftKey)}
								>
									{sheet.colLabel(c)}
									<span
										class="sheet-resize"
										aria-hidden="true"
										onpointerdown={(event) => startResizing(c, event)}
										onclick={(event) => event.stopPropagation()}
									></span>
								</th>
							{/each}
						</tr>
					</thead>
					<tbody>
						{#each shownRows as r (r)}
							<tr data-row={r} class:sheet-fixed-row={r === 0 && sheet.fixesFirstRow}>
								<th
									scope="row"
									class="sheet-row-header"
									class:sheet-row-selected={sheet.activeCell?.row === r}
									onclick={(event) => sheet.selectLine('row', r, event.shiftKey)}
								>{r + 1}</th>
								{#each { length: sheet.cols } as _, c}
									{@const isActive = sheet.isActiveCell(c, r)}
									{@const inRange = sheet.isInSelection(c, r)}
									{@const cell = sheet.cells.get(`${c},${r}`)}
									{@const look = sheet.lookAt(c, r)}
									{@const takesKeyboard = keyboardCell.col === c && keyboardCell.row === r}
									<td
										role="gridcell"
										aria-selected={isActive || inRange}
										tabindex={takesKeyboard && !awaitsText ? 0 : undefined}
										class:sheet-selected={isActive}
										class:sheet-pointed={sheet.isPointedAt(c, r)}
										class:sheet-in-range={inRange && !isActive}
										class:sheet-num={cell && isAmount(cell.value)}
										class:sheet-unbroken={cell && isAmount(cell.value) && !widthOf(c)}
										class:sheet-bold={look !== '' && readLook(look).bold}
										class:sheet-error={!!cell?.error}
										class:sheet-incomplete={!!cell?.uncounted}
										style:width={widthOf(c)}
										style:min-width={widthOf(c)}
										style:max-width={widthOf(c)}
										title={cell && remarkText(cell, sheet.notation)}
										onclick={(e) => handleCellClick(c, r, e)}
										ondblclick={(e) => handleCellDblClick(c, r, e)}
									>
										{#if cell && !(isActive && sheet.editing)}{shownIn(cell, look)}{/if}
										{#if takesKeyboard && awaitsText}
											<textarea
												bind:this={typingField}
												class="sheet-edit-input"
												class:sheet-waiting={!sheet.editing}
												autocomplete="off"
												rows="1"
												value={sheet.editing ? sheet.editValue : ''}
												readonly={sheet.readonly}
												aria-label={spokenCell}
												oninput={handleTyping}
												onblur={() => sheet.commitEdit()}
											></textarea>
										{/if}
									</td>
								{/each}
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		</div>
	{/snippet}
</ContextMenu>

<style>
	.sheet-grid-area {
		flex: 1;
		min-height: 0;
	}

	.sheet-grid-wrap {
		height: 100%;
		overflow: auto;
	}

	.sheet-grid {
		border-collapse: collapse;
		font-size: 12px;
		table-layout: fixed;
		user-select: none;
		outline: none;
	}

	.sheet-resize {
		position: absolute;
		inset: 0 0 0 auto;
		width: 8px;
		cursor: col-resize;
		touch-action: none;
	}

	.sheet-resize:hover {
		background: var(--color-primary);
	}

	.sheet-incomplete::after {
		content: '';
		position: absolute;
		inset: 0 0 auto auto;
		border: 4px solid var(--color-warning);
		border-bottom-color: transparent;
		border-left-color: transparent;
	}

	.sheet-grid th:not(.sheet-row-header),
	.sheet-grid td:not(.sheet-row-header) {
		width: 80px;
		min-width: 80px;
	}

	.sheet-grid thead tr > * {
		position: sticky;
		top: 0;
		z-index: 1;
		padding: 4px 12px;
		font-weight: 600;
		font-size: 11px;
		text-align: center;
		color: var(--color-muted);
		background: var(--surface-1);
		border-bottom: 1px solid var(--color-border);
		border-right: 1px solid var(--color-border);
	}

	.sheet-col-selected {
		background: color-mix(in srgb, var(--color-primary) 12%, var(--surface-1)) !important;
	}

	.sheet-row-header {
		width: 36px;
		min-width: 36px;
		text-align: center;
		font-size: 11px;
		font-weight: 500;
		color: var(--color-muted);
		background: var(--surface-1);
		border-right: 1px solid var(--color-border);
	}

	.sheet-row-selected {
		background: color-mix(in srgb, var(--color-primary) 12%, var(--surface-1)) !important;
	}

	.sheet-grid td {
		padding: 4px 8px;
		border-bottom: 1px solid color-mix(in srgb, var(--color-border) 50%, transparent);
		border-right: 1px solid color-mix(in srgb, var(--color-border) 50%, transparent);
		color: var(--color-fg);
		cursor: cell;
		position: relative;
		overflow-wrap: anywhere;
	}

	.sheet-grid .sheet-row-header {
		padding: 4px;
		cursor: default;
	}

	.sheet-num {
		text-align: right;
		font-family: monospace;
		font-variant-numeric: tabular-nums;
	}

	.sheet-bold {
		font-weight: 700;
	}

	.sheet-grid .sheet-fixed-row > * {
		position: sticky;
		top: 25px;
		z-index: 1;
		background: var(--surface-1);
	}

	.sheet-unbroken {
		white-space: nowrap;
	}

	.sheet-selected {
		outline: 2px solid var(--color-primary);
		outline-offset: -2px;
		background: color-mix(in srgb, var(--color-primary) 8%, transparent);
	}

	.sheet-pointed {
		outline: 1px dashed var(--color-primary);
		outline-offset: -1px;
		background: color-mix(in srgb, var(--color-primary) 10%, transparent);
	}

	.sheet-in-range {
		background: color-mix(in srgb, var(--color-primary) 10%, transparent);
	}

	.sheet-error {
		color: var(--color-error-fg);
		font-size: 11px;
	}

	.sheet-edit-input {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		padding: 4px 8px;
		border: none;
		outline: none;
		background: var(--color-bg);
		color: var(--color-fg);
		font-family: monospace;
		font-size: 12px;
		z-index: 2;
		resize: none;
		white-space: pre;
		overflow: hidden;
		user-select: text;
		scroll-margin: 28px 0 0 36px;
	}

	.sheet-waiting {
		opacity: 0;
		pointer-events: none;
	}

	/* Touch: 44px rows / 96px columns for real tap targets (headers stay
	   sticky), 16px edit input so iOS doesn't zoom. Panning stays native —
	   selection is tap-driven, nothing captures pointer moves. */
	@media (max-width: 767px) {
		.sheet-grid th:not(.sheet-row-header),
		.sheet-grid td:not(.sheet-row-header) {
			width: 96px;
			min-width: 96px;
		}

		.sheet-grid tbody tr {
			height: 44px;
		}

		.sheet-edit-input {
			font-size: 16px;
		}
	}
</style>
