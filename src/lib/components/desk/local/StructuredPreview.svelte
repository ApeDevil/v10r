<!--
@component
A stored version for reading: a sheet or table as one, every other document as its text.
-->
<script lang="ts">
import { untrack } from 'svelte';
import { parseCellRef } from '#lib/desk/formula.ts';
import type { GridDocument } from '#lib/desk/grid-document.ts';
import * as m from '#lib/paraglide/messages.js';
import SpreadsheetGrid from '../panels/spreadsheet/SpreadsheetGrid.svelte';
import { createSpreadsheetState } from '../panels/spreadsheet/spreadsheet.state.svelte.ts';
import { readStructured } from './structured-reading.ts';

interface Props {
	/** Both are read once. Another version needs another preview. */
	name: string;
	text: string;
}

let { name, text }: Props = $props();

function readOnlySheet(grid: GridDocument) {
	const { cells, columnWidths, reading } = grid;
	const filled = Object.keys(cells).map((label) => parseCellRef(label) ?? { col: 0, row: 0 });
	const end = (lines: number[]) => Math.max(0, ...lines) + 1;
	const sheet = createSpreadsheetState(end(filled.map(({ row }) => row)), end(filled.map(({ col }) => col)), reading);
	sheet.fromJSON(cells, columnWidths, grid);
	sheet.readonly = true;
	return sheet;
}

const read = untrack(() => readStructured(name, text));
const sheets =
	read.as === 'grid'
		? (read.sheets ?? [{ name: '', grid: read.grid }]).map(({ name, grid }) => ({ name, sheet: readOnlySheet(grid) }))
		: [];
</script>

{#each sheets as { name, sheet }, at}
	{#if sheets.length > 1}<p>{name || m.workspace_sheet_tab({ number: at + 1 })}</p>{/if}
	<div data-testid="earlier-sheet"><SpreadsheetGrid {sheet} /></div>
{:else}
	<pre data-testid="earlier-text">{text}</pre>
{/each}

<style>
	p {
		margin: 0;
		font-size: var(--text-fluid-sm);
	}

	div,
	pre {
		width: 100%;
		max-height: min(50dvh, 24rem);
		margin: 0;
		overflow: auto;
		border: 1px solid var(--color-border);
		border-radius: var(--radius-md);
	}

	pre {
		padding: var(--spacing-2);
		font-size: var(--text-fluid-xs);
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}
</style>
