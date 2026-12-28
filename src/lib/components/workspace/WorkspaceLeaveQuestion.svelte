<!--
@component
Asks before a workspace is left whose text could not be saved, or that exists only in this tab.
-->
<script lang="ts">
import { ConfirmDialog } from '#lib/components/composites/confirm-dialog/index.ts';
import * as m from '#lib/paraglide/messages.js';
import type { WorkspaceSession } from '#lib/workspace/workspace-session.ts';

let { session }: { session: WorkspaceSession } = $props();

let leave = $state.raw<(() => void) | null>(null);
const isTab = $derived(session.place?.kind === 'tab');

/** Saves first, and goes on at once when nothing would be lost. */
export async function ask(next: () => void) {
	await session.saveAll();
	if (session.losesOnLeaving) leave = next;
	else next();
}
</script>

<ConfirmDialog
	bind:open={() => leave !== null, (open) => { if (!open) leave = null; }}
	title={isTab ? m.workspace_backup_tab_title() : m.workspace_local_discard_title()}
	description={isTab ? m.workspace_backup_tab_leave() : m.workspace_local_discard_text({ count: session.unsaved.length })}
	destructive
	confirmLabel={m.workspace_local_discard()}
	onconfirm={() => {
		leave?.();
		leave = null;
	}}
	oncancel={() => (leave = null)}
/>
