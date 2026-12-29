<!--
@component
A button that opens the workspace controls. Neither they nor the session are loaded before the first press.
-->
<script lang="ts">
import type { ComponentProps } from 'svelte';
import { Button } from '#lib/components/primitives/button/index.ts';
import { Dialog } from '#lib/components/primitives/dialog/index.ts';
import * as m from '#lib/paraglide/messages.js';
import type { WorkspaceSession } from '#lib/workspace/workspace-session.ts';
import type WorkspaceControls from './WorkspaceControls.svelte';

interface Props extends Omit<ComponentProps<typeof WorkspaceControls>, 'session'> {
	loadSession: () => Promise<WorkspaceSession>;
}

let { loadSession, onopendesk, ...controls }: Props = $props();

let open = $state(false);
let failed = $state(false);
let loaded = $state.raw<{ Controls: typeof WorkspaceControls; session: WorkspaceSession } | null>(null);

async function show() {
	open = true;
	failed = false;
	try {
		const { loadWorkspaceControls } = await import('./load-workspace-controls.ts');
		loaded = await loadWorkspaceControls(loadSession);
	} catch {
		failed = true;
	}
}
</script>

<Button size="sm" variant="ghost" icon="i-lucide-hard-drive" aria-haspopup="dialog" onclick={show}>
	<span class="max-sm:sr-only">{m.workspace_controls_title()}</span>
</Button>

<Dialog bind:open title={m.workspace_controls_title()} class="sm:max-w-3xl">
	{#if loaded}
		{@const { Controls, session } = loaded}
		<Controls
			{...controls}
			{session}
			onopendesk={onopendesk && (() => {
				open = false;
				onopendesk();
			})}
		/>
	{:else}
		<p role="status">{failed ? m.workspace_controls_load_failed() : m.workspace_controls_loading()}</p>
	{/if}
</Dialog>
