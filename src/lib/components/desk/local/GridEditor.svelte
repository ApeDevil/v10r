<script lang="ts">
import { untrack } from 'svelte';
import { looksLikeFormula } from '#lib/desk/csv-grid.ts';
import { emptySheet, sheetsText } from '#lib/desk/sheet-file.ts';
import * as m from '#lib/paraglide/messages.js';
import SpreadsheetFormulaBar from '../panels/spreadsheet/SpreadsheetFormulaBar.svelte';
import SpreadsheetGrid from '../panels/spreadsheet/SpreadsheetGrid.svelte';
import SpreadsheetStatusBar from '../panels/spreadsheet/SpreadsheetStatusBar.svelte';
import { OpenSheet } from './open-sheet.svelte.ts';
import SheetTabs from './SheetTabs.svelte';
import { providedSheetDrawing } from './sheet-drawing.ts';
import type { GridReading } from './structured-reading.ts';

interface Props {
	/** Read once. Another document needs another editor. */
	opened: GridReading;
	readonly: boolean;
	onedit: (content: string, from: GridReading) => void;
}

let { opened, readonly, onedit }: Props = $props();

const from = untrack(() => opened);
const loadDrawing = providedSheetDrawing();
const isFileOfSheets = from.sheets !== undefined;

let sheets = $state.raw((from.sheets ?? [{ name: '', grid: from.grid }]).map(openSheet));
let shownAt = $state(0);
let deleted = $state.raw<{ sheet: OpenSheet; at: number } | null>(null);

const current = $derived(sheets[shownAt]);
const names = $derived(sheets.map(({ name }, at) => name || m.workspace_sheet_tab({ number: at + 1 })));

$effect.pre(() => {
	current.sheet.readonly = readonly;
});

function openSheet(stored: { name: string; grid: GridReading['grid'] }) {
	return new OpenSheet(stored, isFileOfSheets, save);
}

function save() {
	onedit(isFileOfSheets ? sheetsText(sheets) : sheets[0].grid.toText(), from);
}

function show(at: number) {
	current.sheet.commitEdit();
	shownAt = at;
}

function add() {
	const taken = new Set(names);
	let number = sheets.length + 1;
	while (taken.has(m.workspace_sheet_tab({ number }))) number++;
	for (const [at, sheet] of sheets.entries()) sheet.name ||= names[at];
	sheets = [...sheets, openSheet({ name: m.workspace_sheet_tab({ number }), grid: emptySheet() })];
	show(sheets.length - 1);
	save();
}

function rename(name: string) {
	current.name = name;
	save();
}

function remove() {
	current.sheet.commitEdit();
	deleted = { sheet: current, at: shownAt };
	const at = shownAt;
	shownAt = Math.max(0, at - 1);
	sheets = sheets.toSpliced(at, 1);
	save();
}

function restore() {
	if (!deleted) return;
	sheets = sheets.toSpliced(deleted.at, 0, deleted.sheet);
	shownAt = deleted.at;
	deleted = null;
	save();
}

const warnsOfFormulas = $derived(
	current.committed.reading === 'text' &&
		Object.values(current.committed.cells).some(({ v }) => typeof v === 'string' && looksLikeFormula(v)),
);
</script>

<div class="grid-editor">
	{#if warnsOfFormulas}<p>{m.workspace_local_formula_text()}</p>{/if}
	{#key current}
		<SpreadsheetFormulaBar sheet={current.sheet} />
		<SpreadsheetGrid sheet={current.sheet} />
		{#if current.sheet.chart && loadDrawing}
			{@const { chart } = current.sheet}
			{#await loadDrawing() then { default: SheetDrawing }}
				<SheetDrawing sheet={current.sheet} {chart} />
			{:catch}
				<p role="alert">{m.workspace_local_no_preview()}</p>
			{/await}
		{/if}
		<SpreadsheetStatusBar sheet={current.sheet} />
	{/key}
	{#if isFileOfSheets}
		<SheetTabs
			{names}
			shown={shownAt}
			{readonly}
			deleted={deleted && (deleted.sheet.name || m.workspace_sheet_tab({ number: deleted.at + 1 }))}
			onshow={show}
			onadd={add}
			onrename={rename}
			ondelete={remove}
			onundelete={restore}
		/>
	{/if}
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
