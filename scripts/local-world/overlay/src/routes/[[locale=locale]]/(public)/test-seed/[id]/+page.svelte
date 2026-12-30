<script lang="ts">
import { TribeEntry } from '#lib/components/tribe/index.ts';
import { TRIBE_ACTIONS } from '#lib/tribe/action.ts';
import { page } from '$app/state';

const id = $derived(page.params.id ?? '');
</script>

<svelte:head><title>Test seed {id}</title></svelte:head>

<main class="mx-auto flex max-w-2xl flex-col gap-4 p-6">
	<h1>Test seed {id}</h1>
	<p>Something to talk about, rate and follow. It exists only on this machine.</p>
	<TribeEntry seed={{ type: 'test', id }} actions={TRIBE_ACTIONS} />
</main>
