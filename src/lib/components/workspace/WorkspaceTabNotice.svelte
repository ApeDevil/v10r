<!--
@component
Says for as long as a tab workspace is open that its documents exist only here, whether something is in no backup file
yet, and asks before the page is left while that is so.
-->
<script lang="ts">
import { createSubscriber } from 'svelte/reactivity';
import { Alert } from '#lib/components/composites/alert/index.ts';
import { Button } from '#lib/components/primitives/button/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { guardUnsavedChanges } from '#lib/state/leave-guard.svelte.ts';
import type { TabWorkspace } from '#lib/workspace/tab-workspace.ts';

interface Props {
	tab: TabWorkspace;
	onsave: () => void;
}

let { tab, onsave }: Props = $props();

const subscribe = $derived(createSubscriber((changed) => tab.watch(changed)));
const hasUncopiedChanges = $derived.by(() => {
	subscribe();
	return tab.hasUncopiedChanges;
});

guardUnsavedChanges(() => tab.hasUncopiedChanges, m.workspace_backup_tab_leave);
</script>

<Alert variant="warning" title={m.workspace_backup_tab_title()}>
	<p>{m.workspace_backup_tab_text()}</p>
	<p class="state">{hasUncopiedChanges ? m.workspace_backup_tab_changed() : m.workspace_backup_tab_copied()}</p>
	<Button size="sm" variant="outline" onclick={onsave}>{m.workspace_backup_save()}</Button>
</Alert>

<style>
	p {
		margin: 0 0 var(--spacing-2);
	}

	.state {
		font-weight: 600;
	}
</style>
