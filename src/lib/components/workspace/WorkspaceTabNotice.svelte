<!--
@component
Says for as long as a tab workspace is open that its documents exist only here, and whether something is in no backup file
yet. Whoever holds the workspace asks before the page is left, because it knows whether leaving loses it.
-->
<script lang="ts">
import { createSubscriber } from 'svelte/reactivity';
import { Alert } from '#lib/components/composites/alert/index.ts';
import { Button } from '#lib/components/primitives/button/index.ts';
import * as m from '#lib/paraglide/messages.js';
import type { TabWorkspace } from '#lib/workspace/tab-workspace.ts';

interface Props {
	tab: TabWorkspace;
	onsave: () => void;
	/** The notice may be made smaller, because it was read. */
	onread?: () => void;
}

let { tab, onsave, onread }: Props = $props();

const subscribe = $derived(createSubscriber((changed) => tab.watch(changed)));
const hasUncopiedChanges = $derived.by(() => {
	subscribe();
	return tab.hasUncopiedChanges;
});
</script>

<Alert variant="warning" title={m.workspace_backup_tab_title()}>
	<p>{m.workspace_backup_tab_text()}</p>
	<p class="state">{hasUncopiedChanges ? m.workspace_backup_tab_changed() : m.workspace_backup_tab_copied()}</p>
	<Button size="sm" variant="outline" onclick={onsave}>{m.workspace_backup_save()}</Button>
	{#if onread}<Button size="sm" onclick={onread}>{m.workspace_local_tab_understood()}</Button>{/if}
</Alert>

<style>
	p {
		margin: 0 0 var(--spacing-2);
	}

	.state {
		font-weight: 600;
	}
</style>
