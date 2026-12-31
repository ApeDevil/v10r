<script lang="ts">
import type { Component } from 'svelte';

const opened: Promise<{ default: Component }> | undefined = import.meta.env.DEV
	? import('./_components/VeloPreview.svelte')
	: undefined;
</script>

{#await opened then preview}
	{@const Preview = preview?.default}
	{#if Preview}<Preview />{/if}
{/await}
