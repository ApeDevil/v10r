<script lang="ts">
import { untrack } from 'svelte';
import { looksLikeFormula } from '#lib/desk/csv-grid.ts';
import { MAX_SHEET_ROWS, parseCellRef } from '#lib/desk/formula.ts';
import { MAX_SHEET_COLUMNS } from '#lib/desk/grid-document.ts';
import * as m from '#lib/paraglide/messages.js';
import SpreadsheetFormulaBar from '../panels/spreadsheet/SpreadsheetFormulaBar.svelte';
import SpreadsheetGrid from '../panels/spreadsheet/SpreadsheetGrid.svelte';
import SpreadsheetStatusBar from '../panels/spreadsheet/SpreadsheetStatusBar.svelte';
import { createSpreadsheetState } from '../panels/spreadsheet/spreadsheet.state.svelte.ts';
import type { GridReading } from './structured-reading.ts';

interface Props {
	/** Read once. Another document needs another editor. */
	opened: GridReading;
	readonly: boolean;
	onedit: (content: string, from: GridReading) => void;
}

let { opened, readonly, onedit }: Props = $props();

const from = untrack(() => opened);
const { grid } = from;

const FEWEST_ROWS = 50;
const ROWS_TO_SPARE = 20;

let committed = $state.raw(grid);
const { reading } = grid;
const lastRow = Math.max(0, ...Object.keys(grid.cells).map((label) => parseCellRef(label)?.row ?? 0));

const sheet = createSpreadsheetState(
	Math.min(MAX_SHEET_ROWS, Math.max(FEWEST_ROWS, lastRow + 1 + ROWS_TO_SPARE)),
	MAX_SHEET_COLUMNS,
	reading,
);
sheet.fromJSON(grid.cells);
$effect.pre(() => {
	sheet.readonly = readonly;
});

const withActiveCell = (raw: string) => {
	const { activeCell } = sheet;
	return activeCell ? committed.withCell(activeCell.col, activeCell.row, raw) : committed;
};

/** What is being typed belongs to the document at once: nothing in a cell is lost with the panel. */
sheet.onChange(
	() => {
		committed = withActiveCell(sheet.activeCellRaw);
		onedit(committed.toText(), from);
	},
	(draft) => onedit((draft ? withActiveCell(sheet.editValue) : committed).toText(), from),
);

const warnsOfFormulas = $derived(
	reading === 'text' && Object.values(committed.cells).some(({ v }) => typeof v === 'string' && looksLikeFormula(v)),
);
</script>

<div class="grid-editor">
	{#if warnsOfFormulas}<p>{m.workspace_local_formula_text()}</p>{/if}
	<SpreadsheetFormulaBar {sheet} />
	<SpreadsheetGrid {sheet} />
	{#if reading === 'values'}<SpreadsheetStatusBar stats={sheet.selectionStats} />{/if}
</div>

<style>
	.grid-editor {
		display: flex;
		flex-direction: column;
		height: 100%;
		min-height: 0;
	}

	p {
		margin: 0;
		padding: var(--spacing-1) var(--spacing-3);
		font-size: var(--text-fluid-xs);
		color: var(--color-muted);
	}
</style>
