<script lang="ts">
import type { SpreadsheetState } from './spreadsheet.state.svelte';

interface Props {
	sheet: SpreadsheetState;
}

let { sheet }: Props = $props();

function handleFormulaKeydown(event: KeyboardEvent) {
	if (event.key === 'Enter' && !(event.shiftKey && sheet.reading === 'text')) {
		event.preventDefault();
		sheet.commitEdit();
	} else if (event.key === 'Escape') {
		sheet.cancelEdit();
	}
}

function handleFormulaInput(event: Event) {
	const target = event.target as HTMLTextAreaElement;
	if (!sheet.editing) {
		sheet.startEditing();
	}
	sheet.editValue = target.value;
}
</script>

<div class="sheet-formula-bar">
	<span class="sheet-cell-ref">{sheet.activeCellLabel || '—'}</span>
	{#if sheet.reading === 'values'}<span class="sheet-fx">fx</span>{/if}
	<textarea
		class="sheet-formula-input"
		autocomplete="off"
		rows={sheet.reading === 'text' ? 2 : 1}
		aria-label={sheet.activeCellLabel}
		value={sheet.editing ? sheet.editValue : sheet.activeCellRaw}
		disabled={!sheet.activeCell}
		readonly={sheet.readonly}
		oninput={handleFormulaInput}
		onblur={() => sheet.commitEdit()}
		onkeydown={handleFormulaKeydown}
		onfocus={() => { if (!sheet.editing) sheet.startEditing(); }}
	></textarea>
</div>

<style>
	.sheet-formula-bar {
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 4px 8px;
		border-bottom: 1px solid var(--color-border);
		background: var(--surface-1);
		font-size: 12px;
	}

	.sheet-cell-ref {
		padding: 2px 8px;
		min-width: 40px;
		text-align: center;
		font-weight: 600;
		font-size: 11px;
		border: 1px solid var(--color-border);
		border-radius: var(--radius-sm);
		background: var(--color-bg);
		color: var(--color-fg);
	}

	.sheet-fx {
		font-style: italic;
		font-weight: 600;
		color: var(--color-muted);
		font-size: 11px;
	}

	.sheet-formula-input {
		flex: 1;
		min-width: 0;
		padding: 2px 8px;
		border: 1px solid var(--color-border);
		border-radius: var(--radius-sm);
		background: var(--color-bg);
		color: var(--color-fg);
		font-family: monospace;
		font-size: 12px;
		resize: vertical;
	}

	.sheet-formula-input:disabled {
		opacity: 0.5;
	}

	/* Touch: 16px formula input (no iOS zoom) at a 44px target. */
	@media (max-width: 767px) {
		.sheet-formula-input {
			font-size: 16px;
			min-height: 44px;
		}

		.sheet-cell-ref {
			display: inline-flex;
			align-items: center;
			justify-content: center;
			min-height: 32px;
		}
	}
</style>
