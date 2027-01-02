<script lang="ts">
import ShowcaseLayout from '#lib/components/composites/showcase-layout/ShowcaseLayout.svelte';
import CrossingMap from './_components/CrossingMap.svelte';
import GarageAttacks from './_components/GarageAttacks.svelte';
import KeyAgreement from './_components/KeyAgreement.svelte';
import MessageAttacks from './_components/MessageAttacks.svelte';

let { data } = $props();
const copy = $derived(data.copy);
</script>

<ShowcaseLayout>
	<div class="page">
		<p class="lede">{copy.words.lede}</p>
		<section aria-labelledby="map"><CrossingMap {...copy.map} /></section>
		<section aria-labelledby="agree"><KeyAgreement words={{ ...copy.words, ...copy.agreement }} /></section>
		<section aria-labelledby="attack">
			<MessageAttacks words={{ ...copy.words, ...copy.attack, ...copy.messageAttacks }} questions={copy.map.questions} />
		</section>
		<section aria-labelledby="garage">
			<GarageAttacks words={{ ...copy.words, ...copy.attack, ...copy.garage }} questions={copy.map.questions} />
		</section>
	</div>
</ShowcaseLayout>

<style>
	.page,
	section {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--spacing-4);
	}

	.page {
		gap: var(--spacing-8);
	}

	.page :global(p) {
		margin: 0;
	}

	.lede {
		color: var(--color-muted);
	}
</style>
