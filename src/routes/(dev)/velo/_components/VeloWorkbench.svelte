<script lang="ts">
import { isLocale } from '#lib/i18n/index.ts';
import figure from '#lib/showcases/3d/velo/velo.glb?url';
import { loadVeloWords } from '#lib/showcases/3d/velo/velo-talks.ts';
import { page } from '$app/state';
import VeloTalks from './VeloTalks.svelte';

const asked = page.url.searchParams.get('language');
const loading = loadVeloWords(isLocale(asked) ? asked : 'en');
</script>

<main>
	{#await loading then words}
		<VeloTalks {words} {figure} />
	{/await}
</main>

<style>
	main {
		max-width: 72rem;
		margin-inline: auto;
		padding: var(--spacing-4);
	}
</style>
