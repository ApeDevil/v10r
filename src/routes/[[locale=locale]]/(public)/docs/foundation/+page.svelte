<script lang="ts">
import { PageHeader } from '#lib/components/composites/index.ts';
import { LinkCard } from '#lib/components/index.ts';
import PatternsTabs from '#lib/components/docs/PatternsTabs.svelte';
import { PageContainer } from '#lib/components/layout/index.ts';

let { data } = $props();
</script>
<PageContainer width="wide" class="pt-7">
	<PatternsTabs />
	<PageHeader {...data.head} />

	<div class="entry-list">
		{#each data.entries as entry (entry.slug)}
			<LinkCard
				href={`/docs/foundation/${entry.slug}`}
				title={entry.title}
				description={entry.description}
			/>
		{/each}
	</div>

</PageContainer>

<style>
	.entry-list {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(320px, 1fr));
		gap: var(--spacing-5);
		margin-bottom: var(--spacing-7);
	}
</style>
