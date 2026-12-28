<!--
@component
The Desk on this device without the rest of the site, for a Desk address that cannot be reached.
-->
<script lang="ts">
import { onMount } from 'svelte';
import { online } from 'svelte/reactivity/window';
import { ToastContainer } from '#lib/components/composites/toast/index.ts';
import { loadLocalSession } from '#lib/components/desk/local/load-local-session.ts';
import { Button } from '#lib/components/primitives/index.ts';
import { WorkspaceStatusMenu } from '#lib/components/workspace/index.ts';
import { getLocale } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { initKeyboardHandler } from '#lib/shortcuts/index.ts';
import { setModalsContext } from '#lib/state/modals.svelte.ts';
import { setToastContext } from '#lib/state/toast.svelte.ts';
import LocalDesk from '../../[[locale=locale]]/(public)/showcases/desk/_local/LocalDesk.svelte';

setToastContext();
setModalsContext();

onMount(initKeyboardHandler);
</script>

<svelte:head>
	<title>Desk · v10r</title>
</svelte:head>

<main>
	<div class="connection" role="status">
		<p>{online.current === false ? m.workspace_offline_away() : m.workspace_offline_back()}</p>
		{#if online.current !== false}
			<Button size="sm" variant="outline" onclick={() => location.reload()}>{m.workspace_offline_reload()}</Button>
		{/if}
		<WorkspaceStatusMenu loadSession={loadLocalSession} locale={getLocale()} />
	</div>
	<LocalDesk />
	<ToastContainer />
</main>

<style>
	main {
		display: flex;
		flex-direction: column;
		height: 100dvh;
		background: var(--color-bg);
		color: var(--color-fg);
	}

	.connection {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--spacing-2) var(--spacing-4);
		padding: var(--spacing-2) var(--spacing-4);
		font-size: var(--text-fluid-sm);
		border-bottom: 1px solid var(--color-border);
	}

	p {
		margin: 0;
	}
</style>
