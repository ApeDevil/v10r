<script lang="ts">
import type { Component } from 'svelte';

const opened: Promise<{ default: Component }> | undefined = import.meta.env.DEV
	? import('./_components/VeloWorkbench.svelte')
	: undefined;
</script>

{#await opened then workbench}
	{@const Workbench = workbench?.default}
	{#if Workbench}<Workbench />{/if}
{/await}
