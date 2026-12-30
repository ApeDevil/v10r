<script lang="ts">
import * as m from '#lib/paraglide/messages.js';
import { remarkText } from './sheet-remarks.ts';
import type { SheetRefusal, SpreadsheetState } from './spreadsheet.state.svelte';

interface Props {
	sheet: SpreadsheetState;
}

let { sheet }: Props = $props();

const REFUSALS: Record<SheetRefusal, () => string> = {
	'no-room': m.workspace_sheet_no_room,
	clipboard: m.workspace_sheet_paste_by_key,
};

const stats = $derived(sheet.selectionStats);
const shown = (value: number) => sheet.notation.number(Math.round(value * 100) / 100);
const message = $derived.by(() => {
	if (sheet.refusal) return REFUSALS[sheet.refusal]();
	return sheet.remark ? `${sheet.remark.cell}: ${remarkText(sheet.remark, sheet.notation)}` : '';
});
</script>

<div class="sheet-status-bar">
	{#if sheet.reading === 'values'}
		<span class="sheet-stat">{m.workspace_sheet_stats_sum()} <strong>{shown(stats.sum)}</strong></span>
		<span class="sheet-stat">{m.workspace_sheet_stats_count()} <strong>{stats.count}</strong></span>
		<span class="sheet-stat">{m.workspace_sheet_stats_average()} <strong>{shown(stats.average)}</strong></span>
		{#if stats.text > 0}
			<span class="sheet-stat">{m.workspace_sheet_stats_text()} <strong>{stats.text}</strong></span>
		{/if}
	{/if}
	<span class="sheet-message" role="status">{message}</span>
</div>

<style>
	.sheet-status-bar {
		display: flex;
		flex-wrap: wrap;
		gap: 0 16px;
		min-height: 25px;
		padding: 4px 12px;
		font-size: 11px;
		color: var(--color-muted);
		border-top: 1px solid var(--color-border);
		background: var(--surface-1);
	}

	.sheet-stat {
		flex-shrink: 0;
		white-space: nowrap;
	}

	.sheet-message {
		color: var(--color-fg);
	}
</style>
