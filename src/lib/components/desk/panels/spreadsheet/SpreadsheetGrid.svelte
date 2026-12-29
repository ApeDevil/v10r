<script lang="ts">
import { MediaQuery } from 'svelte/reactivity';
import ContextMenu from '#lib/components/composites/context-menu/ContextMenu.svelte';
import { isDay } from '#lib/desk/cell-literal.ts';
import type { CellValue } from '#lib/desk/formula.ts';
import { allowedWidth, cellCommands, USUAL_COLUMN_WIDTH } from './sheet-commands.ts';
import { remarkText } from './sheet-remarks.ts';
import type { SpreadsheetState } from './spreadsheet.state.svelte';

interface Props {
	sheet: SpreadsheetState;
}

let { sheet }: Props = $props();

// Coarse pointers have no reliable dblclick — a second tap on the selected
// cell enters edit mode instead.
const coarsePointer = new MediaQuery('(pointer: coarse)', false);

let gridEl: HTMLDivElement;
let editInput: HTMLTextAreaElement | undefined = $state();

$effect(() => {
	// An edit started in the formula bar keeps its focus there.
	if (sheet.editing && gridEl.contains(document.activeElement)) editInput?.focus();
});

$effect(() => {
	const grid = gridEl;
	// A menu gives the focus back to its button while it closes, so the grid takes it afterwards.
	sheet.onTakeFocus(() => setTimeout(() => grid.focus()));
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
	const cell = target instanceof Element ? target.closest('td') : null;
	const row = cell?.closest('tr')?.rowIndex;
	return cell && row && cell.cellIndex > 0 ? { col: cell.cellIndex - 1, row: row - 1 } : null;
}

const isTypingIn = (target: EventTarget | null) => target instanceof HTMLTextAreaElement;

function handlePress(event: MouseEvent) {
	const cell = cellAt(event.target);
	if (cell && event.button === 0 && !coarsePointer.current && !isTypingIn(event.target)) {
		sheet.select(cell.col, cell.row, event.shiftKey);
	}
}

function handleDrag(event: PointerEvent) {
	if (event.buttons !== 1 || event.pointerType !== 'mouse' || sheet.editing || dragged) return;
	const cell = cellAt(event.target);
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
	if (!coarsePointer.current || isTypingIn(event.target)) return;
	if (!event.shiftKey && !sheet.editing && sheet.isActiveCell(col, row)) sheet.startEditing();
	else sheet.select(col, row, event.shiftKey);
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

function handleCellDblClick(col: number, row: number) {
	sheet.select(col, row);
	sheet.startEditing();
}

const ARROWS: Record<string, [number, number]> = {
	ArrowUp: [0, -1],
	ArrowDown: [0, 1],
	ArrowLeft: [-1, 0],
	ArrowRight: [1, 0],
};

function handleGridKeydown(event: KeyboardEvent) {
	if (sheet.editing) {
		if (event.key === 'Enter' && event.shiftKey && sheet.reading === 'text') return;
		if (event.key === 'Enter') sheet.moveSelection(0, 1);
		else if (event.key === 'Escape') sheet.cancelEdit();
		else if (event.key !== 'Tab') return;
		gridEl.focus();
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
			sheet.startEditing();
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
			// Start editing on printable character. The key becomes the draft here, so the
			// browser must not also insert it: the edit input mounts and takes focus before
			// this keydown's default action runs, which would type the character twice.
			if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
				event.preventDefault();
				sheet.startEditing();
				sheet.editValue = event.key;
			}
	}
}
</script>

<ContextMenu items={cellCommands(sheet)}>
	{#snippet trigger({ props })}
		<div {...props} class="sheet-grid-area">
			<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
			<div
				class="sheet-grid-wrap"
				role="grid"
				tabindex="0"
				bind:this={gridEl}
				onkeydown={handleGridKeydown}
				onmousedown={handlePress}
				onpointermove={handleDrag}
				oncontextmenu={handleMenu}
				oncopy={(event) => handleCopy(event)}
				oncut={(event) => handleCopy(event, true)}
				onpaste={handlePaste}
			>
				<table class="sheet-grid">
					<thead>
						<tr>
							<th class="sheet-row-header"></th>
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
						{#each { length: sheet.rows } as _, r}
							<tr>
								<td
									class="sheet-row-header"
									class:sheet-row-selected={sheet.activeCell?.row === r}
									onclick={(event) => sheet.selectLine('row', r, event.shiftKey)}
								>{r + 1}</td>
								{#each { length: sheet.cols } as _, c}
									{@const isActive = sheet.isActiveCell(c, r)}
									{@const inRange = sheet.isInSelection(c, r)}
									{@const cell = sheet.cells.get(`${c},${r}`)}
									<td
										class:sheet-selected={isActive}
										class:sheet-in-range={inRange && !isActive}
										class:sheet-num={cell && isAmount(cell.value)}
										class:sheet-unbroken={cell && isAmount(cell.value) && !widthOf(c)}
										class:sheet-error={!!cell?.error}
										class:sheet-incomplete={!!cell?.uncounted}
										style:width={widthOf(c)}
										style:min-width={widthOf(c)}
										style:max-width={widthOf(c)}
										title={cell && remarkText(cell)}
										onclick={(e) => handleCellClick(c, r, e)}
										ondblclick={() => handleCellDblClick(c, r)}
									>
										{#if isActive && sheet.editing}
											<textarea
												bind:this={editInput}
												class="sheet-edit-input"
												autocomplete="off"
												rows="1"
												bind:value={sheet.editValue}
												aria-label={sheet.activeCellLabel}
												onblur={() => sheet.commitEdit()}
											></textarea>
										{:else if cell}
											{cell.error ?? (sheet.reading === 'text' ? cell.raw : sheet.notation.show(cell.raw, cell.value))}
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
		outline: none;
	}

	.sheet-grid {
		border-collapse: collapse;
		font-size: 12px;
		table-layout: fixed;
		user-select: none;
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

	.sheet-grid thead th {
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

	.sheet-grid td.sheet-row-header {
		padding: 4px;
		cursor: default;
	}

	.sheet-num {
		text-align: right;
		font-family: monospace;
		font-variant-numeric: tabular-nums;
	}

	.sheet-unbroken {
		white-space: nowrap;
	}

	.sheet-selected {
		outline: 2px solid var(--color-primary);
		outline-offset: -2px;
		background: color-mix(in srgb, var(--color-primary) 8%, transparent);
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

		.sheet-grid tbody td {
			height: 44px;
		}

		.sheet-edit-input {
			font-size: 16px;
		}
	}
</style>
