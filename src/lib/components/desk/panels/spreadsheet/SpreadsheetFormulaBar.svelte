<script lang="ts">
import { tick } from 'svelte';
import { DropdownMenu } from '#lib/components/composites/dropdown-menu/index.ts';
import { Button, IconButton } from '#lib/components/primitives/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { lineCommands, lookCommands } from './sheet-commands.ts';
import { FUNCTION_HELP } from './sheet-functions.ts';
import type { SpreadsheetState } from './spreadsheet.state.svelte';

interface Props {
	sheet: SpreadsheetState;
}

let { sheet }: Props = $props();

let input: HTMLTextAreaElement;

const functions = $derived(
	Object.entries(FUNCTION_HELP).map(([name, { example, what }]) => ({
		label: `${sheet.notation.write(example)} · ${what()}`,
		disabled: sheet.readonly || !sheet.activeCell,
		onclick: () => insertFunction(name),
	})),
);

/** After the menu has closed, because it gives the focus back to its button. */
function insertFunction(name: string) {
	setTimeout(async () => {
		input.focus();
		const written = sheet.editValue.startsWith('=') ? sheet.editValue : '=';
		sheet.editValue = `${written}${sheet.notation.functionName(name)}(`;
		await tick();
		input.setSelectionRange(input.value.length, input.value.length);
	});
}

function travel(step: () => void) {
	step();
	sheet.takeFocus();
}

function handleFormulaKeydown(event: KeyboardEvent) {
	if (event.key === 'Enter' && !(event.shiftKey && sheet.reading === 'text')) {
		event.preventDefault();
		sheet.commitEdit();
	} else if (event.key === 'Escape') {
		sheet.cancelEdit();
	}
}

function handleFormulaInput(event: Event) {
	const target = event.target as HTMLTextAreaElement;
	if (!sheet.editing) {
		sheet.startEditing();
	}
	sheet.editValue = target.value;
}
</script>

<div class="sheet-formula-bar">
	<span class="sheet-cell-ref">{sheet.activeCellLabel || '—'}</span>
	<IconButton
		size="sm"
		icon="i-lucide-undo-2"
		label={m.workspace_sheet_undo()}
		title={m.workspace_sheet_undo()}
		disabled={sheet.readonly || !sheet.canUndo}
		onclick={() => travel(sheet.undo)}
	/>
	<IconButton
		size="sm"
		icon="i-lucide-redo-2"
		label={m.workspace_sheet_redo()}
		title={m.workspace_sheet_redo()}
		disabled={sheet.readonly || !sheet.canRedo}
		onclick={() => travel(sheet.redo)}
	/>
	<DropdownMenu items={lineCommands(sheet)} align="start">
		{#snippet trigger({ props })}
			<IconButton {...props} size="sm" icon="i-lucide-table-properties" label={m.workspace_sheet_lines()} title={m.workspace_sheet_lines()} />
		{/snippet}
	</DropdownMenu>
	{#if sheet.reading === 'values'}
		<DropdownMenu items={lookCommands(sheet)} align="start">
			{#snippet trigger({ props })}
				<IconButton {...props} size="sm" icon="i-lucide-type" label={m.workspace_sheet_format()} title={m.workspace_sheet_format()} />
			{/snippet}
		</DropdownMenu>
		<DropdownMenu items={functions} align="start">
			{#snippet trigger({ props })}
				<Button {...props} size="sm" variant="ghost" class="px-2" aria-label={`fx ${m.workspace_sheet_functions()}`} title={m.workspace_sheet_functions()}>
					<span class="sheet-fx">fx</span>
				</Button>
			{/snippet}
		</DropdownMenu>
	{/if}
	<textarea
		bind:this={input}
		class="sheet-formula-input"
		autocomplete="off"
		rows={sheet.reading === 'text' ? 2 : 1}
		aria-label={m.workspace_sheet_content({ cell: sheet.activeCellLabel })}
		value={sheet.editing ? sheet.editValue : sheet.activeCellRaw}
		disabled={!sheet.activeCell}
		readonly={sheet.readonly}
		oninput={handleFormulaInput}
		onblur={() => sheet.commitEdit()}
		onkeydown={handleFormulaKeydown}
		onfocus={() => { if (!sheet.editing) sheet.startEditing(); }}
	></textarea>
</div>

<style>
	.sheet-formula-bar {
		display: flex;
		align-items: center;
		gap: 4px;
		padding: 4px 8px;
		border-bottom: 1px solid var(--color-border);
		background: var(--surface-1);
		font-size: 12px;
	}

	.sheet-cell-ref {
		padding: 2px 8px;
		min-width: 40px;
		text-align: center;
		font-weight: 600;
		font-size: 11px;
		border: 1px solid var(--color-border);
		border-radius: var(--radius-sm);
		background: var(--color-bg);
		color: var(--color-fg);
	}

	.sheet-fx {
		font-style: italic;
		font-weight: 600;
		color: var(--color-muted);
		font-size: 11px;
	}

	.sheet-formula-input {
		flex: 1;
		min-width: 0;
		padding: 2px 8px;
		border: 1px solid var(--color-border);
		border-radius: var(--radius-sm);
		background: var(--color-bg);
		color: var(--color-fg);
		font-family: monospace;
		font-size: 12px;
		resize: vertical;
	}

	.sheet-formula-input:disabled {
		opacity: 0.5;
	}

	/* Touch: 16px formula input (no iOS zoom) at a 44px target. */
	@media (max-width: 767px) {
		.sheet-formula-input {
			font-size: 16px;
			min-height: 44px;
		}

		.sheet-cell-ref {
			display: inline-flex;
			align-items: center;
			justify-content: center;
			min-height: 32px;
		}
	}
</style>
