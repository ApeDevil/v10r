<!--
@component
The sheets of one file: which one is shown, and adding, naming and deleting one.
-->
<script lang="ts">
import { DropdownMenu } from '#lib/components/composites/dropdown-menu/index.ts';
import { Button, IconButton, Input } from '#lib/components/primitives/index.ts';
import { MOST_SHEETS } from '#lib/desk/sheet-file.ts';
import * as m from '#lib/paraglide/messages.js';

interface Props {
	names: readonly string[];
	shown: number;
	readonly: boolean;
	/** The name of a sheet that was just deleted and can come back. */
	deleted: string | null;
	onshow: (at: number) => void;
	onadd: () => void;
	onrename: (name: string) => void;
	ondelete: () => void;
	onundelete: () => void;
}

let { names, shown, readonly, deleted, onshow, onadd, onrename, ondelete, onundelete }: Props = $props();

const LONGEST_NAME = 60;

let naming = $state(false);
let typed = $state('');

function startNaming() {
	typed = names[shown];
	setTimeout(() => {
		naming = true;
	});
}

function rename(event: SubmitEvent) {
	event.preventDefault();
	if (typed.trim()) onrename(typed.trim());
	naming = false;
}
</script>

<div class="tabs">
	<div class="names" role="group" aria-label={m.workspace_sheet_tabs()}>
		{#each names as name, at}
			<Button size="sm" variant={at === shown ? 'secondary' : 'ghost'} aria-pressed={at === shown} onclick={() => onshow(at)}>{name}</Button>
		{/each}
	</div>
	{#if naming}
		<form autocomplete="off" onsubmit={rename}>
			<Input class="h-8 w-40" aria-label={m.workspace_sheet_tab_name()} autocomplete="off" maxlength={LONGEST_NAME} autofocus onkeydown={(event) => { if (event.key === 'Escape') naming = false; }} bind:value={typed} />
			<Button size="sm" type="submit" disabled={!typed.trim()}>{m.workspace_sheet_rename_tab()}</Button>
		</form>
	{:else}
		<DropdownMenu
			align="start"
			items={[
				{ label: m.workspace_sheet_rename_tab(), disabled: readonly, onclick: startNaming },
				{ label: m.workspace_sheet_delete_tab(), disabled: readonly || names.length === 1, onclick: ondelete },
			]}
		>
			{#snippet trigger({ props })}
				<IconButton {...props} size="sm" icon="i-lucide-ellipsis" label={m.workspace_sheet_tab_menu()} title={m.workspace_sheet_tab_menu()} />
			{/snippet}
		</DropdownMenu>
		<IconButton
			size="sm"
			icon="i-lucide-plus"
			label={m.workspace_sheet_add_tab()}
			title={m.workspace_sheet_add_tab()}
			disabled={readonly || names.length >= MOST_SHEETS}
			onclick={onadd}
		/>
	{/if}
	{#if deleted !== null}
		<span role="status">{m.workspace_sheet_tab_deleted({ name: deleted })}</span>
		<Button size="sm" variant="outline" disabled={readonly} onclick={onundelete}>{m.workspace_local_undo()}</Button>
	{/if}
</div>

<style>
	.tabs {
		display: flex;
		flex-shrink: 0;
		align-items: center;
		gap: var(--spacing-1);
		padding: var(--spacing-1) var(--spacing-2);
		overflow-x: auto;
		font-size: var(--text-fluid-xs);
		white-space: nowrap;
		border-top: 1px solid var(--color-border);
	}

	.names,
	form {
		display: flex;
		align-items: center;
		gap: var(--spacing-1);
	}
</style>
