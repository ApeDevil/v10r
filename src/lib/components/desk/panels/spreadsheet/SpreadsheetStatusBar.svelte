<script lang="ts">
import { Button } from '#lib/components/primitives/index.ts';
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
	'rows-hidden': m.workspace_sheet_rows_hidden,
	'nothing-to-sort': m.workspace_sheet_nothing_to_sort,
	'nothing-to-draw': m.workspace_sheet_nothing_to_draw,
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
	{#if sheet.hiddenRows.size > 0}
		<span class="sheet-stat">{m.workspace_sheet_hidden_rows({ count: sheet.hiddenRows.size })}</span>
		<Button size="sm" variant="ghost" onclick={() => sheet.showAllRows()}>{m.workspace_sheet_all_rows()}</Button>
	{/if}
	<span class="sheet-message" role="status">{message}</span>
</div>

<style>
	.sheet-status-bar {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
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
