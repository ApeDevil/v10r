<!--
@component
Says whether the Desk on this device opens without a connection in this browser, and prepares it when asked.
-->
<script lang="ts">
import { onMount } from 'svelte';
import { online } from 'svelte/reactivity/window';
import { Button } from '#lib/components/primitives/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { type OfflineDeskState, offlineDeskState, prepareOfflineDesk } from '#lib/pwa/prepare-offline-desk.ts';

let readiness = $state.raw<OfflineDeskState>({ state: 'unavailable' });

const refresh = async () => {
	if (readiness.state !== 'preparing') readiness = await offlineDeskState();
};
onMount(refresh);

function prepare() {
	readiness = { state: 'preparing', done: 0, total: 0 };
	prepareOfflineDesk((progress) => {
		readiness = progress;
	});
}
</script>

<svelte:window onfocus={refresh} />

{#if readiness.state !== 'unavailable'}
	<p data-offline={readiness.state}>
		<span role="status">
			{#if readiness.state === 'ready'}
				{m.workspace_offline_ready()}
			{:else if readiness.state === 'preparing'}
				{m.workspace_offline_preparing({ done: readiness.done, total: readiness.total })}
			{:else if readiness.state === 'failed'}
				{m.workspace_offline_failed()}
			{:else if online.current === false}
				{m.workspace_offline_missing()}
			{/if}
		</span>
		{#if (readiness.state === 'missing' || readiness.state === 'failed') && online.current !== false}
			<Button size="sm" variant="outline" onclick={prepare}>{m.workspace_offline_prepare()}</Button>
		{/if}
	</p>
{/if}

<style>
	p {
		margin: 0;
		font-size: var(--text-fluid-sm);
		color: var(--color-muted);
	}
</style>
