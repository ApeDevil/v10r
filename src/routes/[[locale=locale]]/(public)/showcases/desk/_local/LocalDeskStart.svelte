<!--
@component
What the Desk on this device shows before a workspace is open: the way back to the last one first, then a new one.
-->
<script lang="ts">
import { onMount } from 'svelte';
import { localWorkspaceSession } from '#lib/components/desk/local/index.ts';
import { Button } from '#lib/components/primitives/index.ts';
import { FOLDER_PROBLEM_TEXT } from '#lib/components/workspace/index.ts';
import * as m from '#lib/paraglide/messages.js';
import {
	canWorkInFolder,
	type FolderProblem,
	lookAtRemembered,
	reconnectWorkspace,
} from '#lib/workspace/folder-connection.ts';
import { type RememberedFolder, rememberedFolders, rememberFolder } from '#lib/workspace/remembered-folders.ts';
import BetaNote from './BetaNote.svelte';
import type { OfflineReadiness } from './offline-readiness.svelte.ts';

interface Props {
	offline: OfflineReadiness;
	onsetup: (start: 'create' | 'open') => void;
	onbackup: () => void;
	onoffline: () => void;
}

let { offline, onsetup, onbackup, onoffline }: Props = $props();

const session = localWorkspaceSession();
const folders = canWorkInFolder();
let last = $state.raw<{ entry: RememberedFolder; name: string } | null>(null);
let problem = $state<FolderProblem | null>(null);
let waiting = $state(false);

/** The one that was open last and is still there. */
onMount(async () => {
	if (!folders) return;
	for (const entry of await rememberedFolders()) {
		const look = await lookAtRemembered(entry.folder, entry.workspace);
		if (look.state === 'gone') continue;
		last = { entry, name: look.state === 'known' ? look.name : entry.folder.name };
		return;
	}
});

/** Starts inside the click, because the browser asks only then. */
async function goOn({ folder, workspace }: RememberedFolder) {
	problem = null;
	waiting = true;
	const answer = await reconnectWorkspace(folder, workspace);
	waiting = false;
	if (answer.status === 'refused') problem = answer.problem;
	if (answer.status !== 'connected') return;
	void rememberFolder(folder, workspace);
	await session.enter(answer);
}
</script>

<div class="start">
	<BetaNote />
	<h2>{folders ? m.workspace_setup_title() : m.workspace_local_tab_heading()}</h2>
	{#if folders}
		{#if last}
			{@const { entry, name } = last}
			<Button disabled={waiting} onclick={() => goOn(entry)}>{m.workspace_local_continue({ name })}</Button>
			{#if problem}<p role="alert">{FOLDER_PROBLEM_TEXT[problem]()}</p>{/if}
		{:else}
			<p>{m.workspace_setup_intro()}</p>
		{/if}
		<div class="choices">
			<Button variant={last ? 'outline' : 'default'} disabled={waiting} onclick={() => onsetup('create')}>{m.workspace_setup_create()}</Button>
			<Button variant="outline" disabled={waiting} onclick={() => onsetup('open')}>{m.workspace_setup_open()}</Button>
			<Button variant="ghost" onclick={onbackup}>{m.workspace_backup_open_heading()}</Button>
		</div>
	{:else}
		<p>{m.workspace_setup_unsupported_title()}. {m.workspace_setup_unsupported_text()}</p>
		<p>{m.workspace_backup_tab_text()}</p>
		<div class="choices">
			<Button onclick={() => session.startInTab(m.workspace_local_first_name())}>{m.workspace_local_start_in_tab()}</Button>
			<Button variant="outline" onclick={onbackup}>{m.workspace_backup_open_heading()}</Button>
		</div>
	{/if}
	{#if offline.text || offline.canPrepare}
		<p class="note">
			<span role="status">{offline.text ?? ''}</span>
			{#if offline.canPrepare}
				<Button size="sm" variant="ghost" onclick={onoffline}>{m.workspace_offline_prepare()}</Button>
			{/if}
		</p>
	{/if}
</div>

<style>
	.start {
		display: grid;
		justify-items: start;
		gap: var(--spacing-4);
		max-width: 40rem;
		margin: auto;
		padding: var(--spacing-6);
	}

	.choices {
		display: flex;
		flex-wrap: wrap;
		gap: var(--spacing-3);
	}

	h2,
	p {
		margin: 0;
	}

	h2 {
		font-size: var(--text-fluid-lg);
	}

	.note {
		font-size: var(--text-fluid-sm);
		color: var(--color-muted);
	}
</style>
