<!--
@component
One picture of the open project.
-->
<script lang="ts">
import { Dialog } from '#lib/components/primitives/index.ts';
import * as m from '#lib/paraglide/messages.js';
import type { AssetId } from '#lib/workspace/identity.ts';
import { localWorkspaceSession } from './local-workspace-session.svelte.ts';
import { nameOf } from './project-tree.ts';

let { id, path, onclose }: { id: AssetId; path: string; onclose: () => void } = $props();

let address = $state<string | null>(null);
let unreadable = $state(false);

$effect(() => {
	let current = true;
	let shown: string | null = null;
	void localWorkspaceSession()
		.readPicture(id)
		.then((picture) => {
			if (!current) return;
			if (picture) address = shown = URL.createObjectURL(picture);
			else unreadable = true;
		});
	return () => {
		current = false;
		if (shown) URL.revokeObjectURL(shown);
	};
});
</script>

<Dialog bind:open={() => true, (open) => { if (!open) onclose(); }} title={nameOf(path)} class="sm:max-w-3xl">
	{#if unreadable}
		<p role="alert">{m.workspace_local_picture_unreadable()}</p>
	{:else if address}
		<img src={address} alt={nameOf(path)} onerror={() => (unreadable = true)} />
	{/if}
</Dialog>

<style>
	img {
		display: block;
		max-width: 100%;
		max-height: 70dvh;
		margin: 0 auto;
		object-fit: contain;
	}

	p {
		margin: 0;
	}
</style>
