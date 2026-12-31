<script lang="ts">
import { isLocale } from '#lib/i18n/index.ts';
import wide from '#lib/showcases/3d/velo/velo.glb?url';
import tall from '#lib/showcases/3d/velo/velo-for-phones.glb?url';
import { loadVeloNarration } from '#lib/showcases/3d/velo/velo-narration.ts';
import { loadVeloWords } from '#lib/showcases/3d/velo/velo-talks.ts';
import { page } from '$app/state';
import VeloTalks from './VeloTalks.svelte';

const asked = page.url.searchParams.get('language');
const locale = isLocale(asked) ? asked : 'en';
const loading = Promise.all([loadVeloWords(locale), loadVeloNarration(locale)]);
</script>

<main>
	{#await loading then [words, narration]}
		<VeloTalks {words} figures={{ wide, tall }} {narration} />
	{/await}
</main>

<style>
	main {
		max-width: 72rem;
		margin-inline: auto;
		padding: var(--spacing-4);
	}
</style>
