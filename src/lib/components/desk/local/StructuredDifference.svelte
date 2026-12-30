<!--
@component
Two versions of a sheet or a table as a list of the cells that differ. Every other document is compared as text.
-->
<script lang="ts">
import { Button } from '#lib/components/primitives/index.ts';
import type { GridDocument } from '#lib/desk/grid-document.ts';
import { changedCells, withBothChanges } from '#lib/desk/sheet-changes.ts';
import * as m from '#lib/paraglide/messages.js';
import { personalNotation } from '../panels/spreadsheet/personal-notation.ts';
import { readStructured } from './structured-reading.ts';
import TextDifference from './TextDifference.svelte';

interface Props {
	left: { heading: string; text: string };
	right: { heading: string; text: string };
	name: string;
	/** The version both started from. */
	base?: string;
	onmerge?: (text: string) => void;
}

let { left, right, name, base, onmerge }: Props = $props();

const MAX_CELLS = 200;
const notation = personalNotation();

function gridOf(text: string): GridDocument | null {
	const read = readStructured(name, text);
	return read.as === 'grid' ? read.grid : null;
}

const grids = $derived.by(() => {
	const [one, other] = [gridOf(left.text), gridOf(right.text)];
	return one && other && { one, other };
});
const cells = $derived(grids ? changedCells(grids.one, grids.other) : []);
const merged = $derived.by(() => {
	const from = grids && base !== undefined ? gridOf(base) : null;
	return grids && from ? withBothChanges(from, grids.other, grids.one) : null;
});
const shown = (raw: string) => (grids?.one.reading === 'values' ? notation.write(raw) : raw);
</script>

{#snippet content(raw: string)}
	{#if raw === ''}<em>{m.workspace_sheet_empty_cell()}</em>{:else}{shown(raw)}{/if}
{/snippet}

{#if !grids}
	<TextDifference {left} {right} />
{:else if cells.length === 0}
	<p>{m.workspace_sheet_same_cells()}</p>
{:else}
	<div class="cells">
		<table data-testid="cell-difference">
			<thead>
				<tr>
					<th scope="col">{m.workspace_sheet_cell()}</th>
					<th scope="col">{left.heading}</th>
					<th scope="col">{right.heading}</th>
				</tr>
			</thead>
			<tbody>
				{#each cells.slice(0, MAX_CELLS) as { label, before, raw } (label)}
					<tr>
						<th scope="row">{label}</th>
						<td>{@render content(before)}</td>
						<td>{@render content(raw)}</td>
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
	{#if cells.length > MAX_CELLS}<p>{m.workspace_local_differences_more({ count: MAX_CELLS })}</p>{/if}
	{#if merged && onmerge}
		<p>{m.workspace_sheet_other_cells()}</p>
		<Button size="sm" onclick={() => onmerge(merged.toText())}>{m.workspace_sheet_take_both()}</Button>
	{/if}
{/if}

<style>
	.cells {
		width: 100%;
		max-height: 16rem;
		overflow: auto;
		border: 1px solid var(--color-border);
		border-radius: var(--radius-md);
	}

	table {
		width: 100%;
		border-collapse: collapse;
		font-size: var(--text-fluid-xs);
	}

	th,
	td {
		padding: var(--spacing-1) var(--spacing-2);
		text-align: start;
		overflow-wrap: anywhere;
		border-bottom: 1px solid var(--color-border);
	}

	thead th {
		position: sticky;
		top: 0;
		background: var(--color-bg);
	}

	em {
		color: var(--color-muted);
	}

	p {
		margin: 0;
		font-size: var(--text-fluid-xs);
	}
</style>
