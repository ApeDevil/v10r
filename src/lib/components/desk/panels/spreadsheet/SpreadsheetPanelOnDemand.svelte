<script lang="ts">
import type { Component } from 'svelte';

let { panelId }: { panelId: string } = $props();

let Panel = $state.raw<Component<{ panelId: string }> | null>(null);

/** Kept in state, because a panel drawn inside `{#await}` is drawn again while a person types in it. */
$effect(() => {
	import('./SpreadsheetPanel.svelte').then(({ default: loaded }) => {
		Panel = loaded;
	});
});
</script>

{#if Panel}<Panel {panelId} />{/if}
