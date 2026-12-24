<script lang="ts">
import SpreadsheetFormulaBar from '#lib/components/desk/panels/spreadsheet/SpreadsheetFormulaBar.svelte';
import SpreadsheetGrid from '#lib/components/desk/panels/spreadsheet/SpreadsheetGrid.svelte';
import SpreadsheetStatusBar from '#lib/components/desk/panels/spreadsheet/SpreadsheetStatusBar.svelte';
import { createSpreadsheetState } from '#lib/components/desk/panels/spreadsheet/spreadsheet.state.svelte.ts';
import { SHEET_FIXTURE } from '#lib/components/desk/supply/supply-fixtures.ts';
import type { SpreadsheetCells } from '#lib/desk/spreadsheet-cells.ts';
import { GUEST_SHEET_KEY } from './guest-desk-catalog.ts';

const sheet = createSpreadsheetState(12, 6);
const stored = localStorage.getItem(GUEST_SHEET_KEY);
sheet.fromJSON(stored ? (JSON.parse(stored) as SpreadsheetCells) : SHEET_FIXTURE);

let timer: ReturnType<typeof setTimeout> | undefined;

sheet.onChange(
	(cells) => {
		clearTimeout(timer);
		timer = setTimeout(() => localStorage.setItem(GUEST_SHEET_KEY, JSON.stringify(cells)), 400);
	},
	() => {},
);

$effect(() => () => {
	clearTimeout(timer);
	localStorage.setItem(GUEST_SHEET_KEY, JSON.stringify(sheet.toJSON()));
});
</script>

<div class="flex flex-col h-full min-h-0" data-testid="guest-sheet">
	<SpreadsheetFormulaBar {sheet} />
	<SpreadsheetGrid {sheet} />
	<SpreadsheetStatusBar stats={sheet.selectionStats} />
</div>
