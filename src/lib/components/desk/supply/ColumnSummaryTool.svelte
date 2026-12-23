<script lang="ts">
import type { SpreadsheetState } from '#lib/components/desk/panels/spreadsheet/spreadsheet.state.svelte.ts';
import { Button, RadioGroup } from '#lib/components/primitives/index.ts';
import { cellLabel, colLabel } from '#lib/desk/formula.ts';

interface Props {
	sheet: SpreadsheetState | undefined;
	onclose: () => void;
}

let { sheet, onclose }: Props = $props();

const FUNCTIONS = ['SUM', 'AVERAGE', 'MAX'] as const;

let column = $state('1');
let fn = $state<string>('SUM');
let applied = $state<string | null>(null);

const columnOptions = $derived(
	[1, 2].map((col) => ({
		value: String(col),
		label: `${colLabel(col)} · ${String(sheet?.getCell(col, 0)?.value ?? '')}`,
	})),
);

function lastFilledRow(col: number): number {
	let last = 0;
	for (let row = 1; row < (sheet?.rows ?? 0); row++) {
		const raw = sheet?.getCell(col, row)?.raw;
		if (raw && !raw.startsWith('=')) last = row;
	}
	return last;
}

function apply() {
	if (!sheet) return;
	const col = Number(column);
	const last = lastFilledRow(col);
	if (last < 1) return;
	const target = { col, row: last + 1 };
	const formula = `=${fn}(${cellLabel(col, 1)}:${cellLabel(col, last)})`;
	sheet.setCellRaw(target.col, target.row, formula);
	sheet.select(target.col, target.row);
	applied = `${cellLabel(target.col, target.row)} ${formula}`;
}
</script>

<section class="flex flex-col gap-2 p-3 border-t" aria-label="Column summary" data-testid="column-summary">
	<div class="flex flex-wrap items-center gap-3">
		<RadioGroup legend="Column" orientation="horizontal" options={columnOptions} bind:value={column} />
		<RadioGroup
			legend="Function"
			orientation="horizontal"
			options={FUNCTIONS.map((f) => ({ value: f, label: f }))}
			bind:value={fn}
		/>
	</div>
	<div class="flex flex-wrap items-center gap-3">
		<Button size="sm" onclick={apply} disabled={!sheet}>Insert summary</Button>
		<Button size="sm" variant="ghost" onclick={onclose}>Close tool</Button>
		{#if applied}<span role="status">Inserted {applied}</span>{/if}
	</div>
</section>

