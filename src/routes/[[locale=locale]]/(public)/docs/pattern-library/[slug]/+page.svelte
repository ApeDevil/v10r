<script lang="ts">
import DocPage from '#lib/components/docs/DocPage.svelte';
import { localizeHref } from '#lib/i18n/index.ts';
import PatternLead from './_sections/PatternLead.svelte';

let { data } = $props();

const RELATION = { builds_on: 'foundation', composes: 'part of the procedure', references: 'context' } as const;
</script>

<DocPage
	entry={{ ...data.entry, description: data.plain ?? data.entry.description }}
	html={data.html}
	toc={data.toc}
	wholeReading={data.wholeReading}
	breadcrumbs={[
		{ label: 'Home', href: '/' },
		{ label: 'Docs', href: '/docs' },
		{ label: 'Pattern Library', href: '/docs/pattern-library' },
		{ label: data.entry.title },
	]}
	backHref="/docs/pattern-library"
	backLabel="Pattern Library"
>
	{#if data.lead}<PatternLead {...data.lead} />{/if}
</DocPage>
{#if data.appliedBy.length > 0}
	<aside class="applied-by" aria-labelledby="applied-by-heading">
		<h2 id="applied-by-heading">Applied by workflows</h2>
		<p class="note">
			Each workflow page declares how it uses this record: as a foundation, as a part of its procedure, or as
			context only. Following a workflow verifies nothing; maturity comes from executed checks.
		</p>
		<ul>
			{#each data.appliedBy as entry (entry.slug + entry.relation)}
				<li>
					<a href={localizeHref(entry.href)}>{entry.title}</a>
					<span class="meta">{RELATION[entry.relation]}{entry.level && entry.level !== 'required' ? ` (${entry.level})` : ''}: {entry.why}</span>
				</li>
			{/each}
		</ul>
	</aside>
{/if}

<style>
	.applied-by {
		max-width: 72rem;
		margin: var(--spacing-6) auto;
		padding: var(--spacing-4) var(--spacing-5);
		border-top: 1px solid var(--color-border);
	}

	h2 {
		font-size: var(--text-xs);
		font-weight: 600;
		text-transform: uppercase;
		letter-spacing: 0.08em;
		color: var(--color-muted);
		margin: 0 0 var(--spacing-1);
	}

	.note,
	.meta {
		font-size: var(--text-sm);
		color: var(--color-muted);
	}

	ul {
		list-style: none;
		padding: 0;
		display: grid;
		gap: var(--spacing-2);
	}

	li {
		display: flex;
		flex-direction: column;
	}

	a {
		font-weight: 600;
		color: var(--color-primary);
	}
</style>
