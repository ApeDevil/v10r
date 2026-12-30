<!--
@component
Two versions of a sheet or a table as a list of the cells that differ. Every other document is compared as text.
-->
<script lang="ts">
import { Button } from '#lib/components/primitives/index.ts';
import { readLook } from '#lib/desk/cell-look.ts';
import { parseLiteral } from '#lib/desk/formula.ts';
import { changedCells, sheetsWithBothChanges, withBothChanges } from '#lib/desk/sheet-changes.ts';
import { type NamedSheet, sheetsText } from '#lib/desk/sheet-file.ts';
import * as m from '#lib/paraglide/messages.js';
import { personalNotation } from '../panels/spreadsheet/personal-notation.ts';
import { type GridReading, readStructured } from './structured-reading.ts';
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

function gridOf(text: string): GridReading | null {
	const read = readStructured(name, text);
	return read.as === 'grid' ? read : null;
}

const sheetsOf = ({ grid, sheets }: GridReading): readonly NamedSheet[] => sheets ?? [{ name: '', grid }];
/** A sheet that only one of the two has counts as an empty one on the other side. */
const NOTHING: Pick<NamedSheet['grid'], 'cells'> = { cells: {} };

const grids = $derived.by(() => {
	const [one, other] = [gridOf(left.text), gridOf(right.text)];
	return one && other && { one, other };
});
const cells = $derived.by(() => {
	if (!grids) return [];
	const [ones, others] = [sheetsOf(grids.one), sheetsOf(grids.other)];
	const isOne = ones.length === 1 && others.length === 1;
	const names = [...new Set([...ones, ...others].map((sheet) => sheet.name))];
	if (isOne) return changedCells(ones[0].grid, others[0].grid).map((cell) => ({ ...cell, place: cell.label }));
	return names.flatMap((sheetName) => {
		const [one, other] = [ones, others].map(
			(sheets) => sheets.find((sheet) => sheet.name === sheetName)?.grid ?? NOTHING,
		);
		return changedCells(one, other).map((cell) => ({ ...cell, place: `${sheetName} ${cell.label}`.trim() }));
	});
});
const merged = $derived.by(() => {
	const from = grids && base !== undefined ? gridOf(base) : null;
	if (!grids || !from) return null;
	if (!from.sheets) return withBothChanges(from.grid, grids.other.grid, grids.one.grid)?.toText() ?? null;
	const both = sheetsWithBothChanges(from.sheets, sheetsOf(grids.other), sheetsOf(grids.one));
	return both && sheetsText(both);
});
function shown(raw: string, look: string, onlyLooks: boolean) {
	if (grids?.one.grid.reading !== 'values') return raw;
	return onlyLooks && !raw.startsWith('=') ? notation.show(raw, parseLiteral(raw), look) : notation.write(raw);
}
</script>

{#snippet content(raw: string, look: string, onlyLooks: boolean)}
	{#if raw === ''}<em>{m.workspace_sheet_empty_cell()}</em>{:else if onlyLooks && readLook(look).bold}<strong>{shown(raw, look, onlyLooks)}</strong>{:else}{shown(raw, look, onlyLooks)}{/if}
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
				{#each cells.slice(0, MAX_CELLS) as { place, before, raw, looks } (place)}
					<tr>
						<th scope="row">{place}</th>
						<td>{@render content(before, looks.before, before === raw)}</td>
						<td>{@render content(raw, looks.after, before === raw)}</td>
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
	{#if cells.length > MAX_CELLS}<p>{m.workspace_local_differences_more({ count: MAX_CELLS })}</p>{/if}
	{#if merged && onmerge}
		<p>{m.workspace_sheet_other_cells()}</p>
		<Button size="sm" onclick={() => onmerge(merged)}>{m.workspace_sheet_take_both()}</Button>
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
