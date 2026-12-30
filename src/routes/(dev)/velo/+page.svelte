<script lang="ts">
import figure from '#lib/showcases/3d/velo/velo.glb?url';
import VeloTalks from './_components/VeloTalks.svelte';

let { data } = $props();
</script>

<svelte:head><title>{data.words.supply.title}</title></svelte:head>

<main>
	<VeloTalks words={data.words} {figure} />
</main>

<style>
	main {
		max-width: 72rem;
		margin-inline: auto;
		padding: var(--spacing-4);
	}
</style>
