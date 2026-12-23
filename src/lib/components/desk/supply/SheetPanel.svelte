<script lang="ts">
import { onMount } from 'svelte';
import SpreadsheetFormulaBar from '#lib/components/desk/panels/spreadsheet/SpreadsheetFormulaBar.svelte';
import SpreadsheetGrid from '#lib/components/desk/panels/spreadsheet/SpreadsheetGrid.svelte';
import SpreadsheetStatusBar from '#lib/components/desk/panels/spreadsheet/SpreadsheetStatusBar.svelte';
import { createSpreadsheetState } from '#lib/components/desk/panels/spreadsheet/spreadsheet.state.svelte.ts';
import type { SpreadsheetCells } from '#lib/desk/spreadsheet-cells.ts';
import { SHEET_FIXTURE } from './supply-fixtures.ts';
import type { SupplyPanelProps } from './supply-panel.ts';

let { documentKey, unit, producer, sessions }: SupplyPanelProps = $props();

// svelte-ignore state_referenced_locally
const sheet = createSpreadsheetState(12, 6);
// svelte-ignore state_referenced_locally
const opened = sessions.sheet(documentKey, SHEET_FIXTURE);
sheet.fromJSON(opened.cells);
// svelte-ignore state_referenced_locally
sessions.liveSheets.set(documentKey, sheet);

// svelte-ignore state_referenced_locally
producer.emit(unit, 'data-settled', {
	resource: `sheet-session:${documentKey}`,
	outcome: 'ok',
	bytes: null,
	cache: opened.origin === 'local-storage' ? 'unknown' : 'memory',
	revalidated: null,
	store: opened.origin === 'local-storage' ? 'local-storage' : 'memory',
	edit: opened.origin === 'fixture' ? 'saved' : 'restored',
});

let stopSave: (() => void) | null = null;

function scheduleSave(cells: SpreadsheetCells) {
	stopSave?.();
	const timer = setTimeout(() => {
		sessions.saveSheet(documentKey, cells);
		producer.emit(unit, 'data-settled', {
			resource: `sheet-session:${documentKey}`,
			outcome: 'ok',
			bytes: null,
			cache: 'memory',
			revalidated: null,
			store: 'local-storage',
			edit: 'saved',
		});
		stopSave?.();
		stopSave = null;
	}, 400);
	stopSave = producer.startWork(unit, 'timer', 'autosave', () => clearTimeout(timer));
}

sheet.onChange(
	(cells) => scheduleSave(cells),
	() => {},
);

onMount(() => {
	const onStorage = (event: StorageEvent) => {
		if (event.key !== sessions.storageKey || !event.newValue) return;
		const cells = JSON.parse(event.newValue).sheets?.[documentKey] as SpreadsheetCells | undefined;
		if (cells) sheet.fromJSON(cells);
	};
	window.addEventListener('storage', onStorage);
	const stopListening = producer.startWork(unit, 'listener', 'cross-tab-sync', () =>
		window.removeEventListener('storage', onStorage),
	);
	return () => {
		if (stopSave) {
			sessions.saveSheet(documentKey, sheet.toJSON());
			stopSave();
		}
		stopListening();
		sessions.liveSheets.delete(documentKey);
	};
});
</script>

<div class="flex flex-col h-full min-h-0" data-testid="supply-sheet">
	<SpreadsheetFormulaBar {sheet} />
	<SpreadsheetGrid {sheet} />
	<SpreadsheetStatusBar stats={sheet.selectionStats} />
</div>

