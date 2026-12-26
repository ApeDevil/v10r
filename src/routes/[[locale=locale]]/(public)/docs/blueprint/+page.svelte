<script lang="ts">
import { BackLink, EmptyState, PageHeader } from '#lib/components/composites/index.ts';
import { Input, LinkCard } from '#lib/components/index.ts';
import { PageContainer } from '#lib/components/layout/index.ts';
import { tokenize } from '#lib/search/match.ts';

let { data } = $props();

let filter = $state('');
const words = $derived(tokenize(filter));
const topics = $derived(
	data.topics
		.map((topic) => ({
			...topic,
			documents: topic.documents.filter((document) => {
				const text = `${topic.title} ${document.title} ${document.description}`.toLowerCase();
				return words.every((word) => text.includes(word));
			}),
		}))
		.filter((topic) => topic.documents.length > 0),
);
const total = $derived(topics.reduce((sum, topic) => sum + topic.documents.length, 0));
</script>
<PageContainer width="wide" class="pt-7">
	<PageHeader
		title="Blueprint"
		description="Implementation patterns: how features are wired together using the stack."
		breadcrumbs={[{ label: 'Home', href: '/' }, { label: 'Docs', href: '/docs' }, { label: 'Blueprint' }]}
	/>

	<div class="filter">
		<Input type="search" bind:value={filter} placeholder="Filter by word…" aria-label="Filter the documents" />
		<p class="count" role="status">{total} documents in {topics.length} topics</p>
	</div>

	{#each topics as topic (topic.id)}
		<details class="topic" open={words.length > 0}>
			<summary>
				<span class="i-lucide-chevron-right chevron" aria-hidden="true"></span>
				<h2>{topic.title}</h2>
				<span class="count">{topic.documents.length}</span>
			</summary>
			<div class="entry-list">
				{#each topic.documents as document (document.slug)}
					<LinkCard
						href={`/docs/blueprint/${document.slug}`}
						title={document.title}
						description={document.description}
					/>
				{/each}
			</div>
		</details>
	{:else}
		<EmptyState title="No document has these words" description="Try another word, or search the whole site." />
	{/each}

	<BackLink href="/docs" label="Docs" />
</PageContainer>

<style>
	.filter {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--spacing-4);
		margin-bottom: var(--spacing-5);
	}
	.filter :global(input) {
		max-width: 24rem;
	}
	.count {
		margin: 0;
		font-size: var(--text-sm);
		color: var(--color-muted);
	}
	.topic {
		border-top: 1px solid var(--color-border);
	}
	.topic:last-of-type {
		border-bottom: 1px solid var(--color-border);
		margin-bottom: var(--spacing-7);
	}
	summary {
		display: flex;
		align-items: center;
		gap: var(--spacing-3);
		min-height: 2.75rem;
		padding: var(--spacing-3) 0;
		cursor: pointer;
		list-style: none;
	}
	summary::-webkit-details-marker {
		display: none;
	}
	summary:focus-visible {
		outline: 2px solid var(--color-primary);
		outline-offset: 2px;
	}
	h2 {
		margin: 0;
		font-size: var(--text-h3);
	}
	.chevron {
		flex-shrink: 0;
		color: var(--color-muted);
		transition: transform 150ms;
	}
	.topic[open] .chevron {
		transform: rotate(90deg);
	}
	.entry-list {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(320px, 100%), 1fr));
		gap: var(--spacing-5);
		padding: var(--spacing-3) 0 var(--spacing-6);
	}
</style>
