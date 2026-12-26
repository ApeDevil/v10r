<script lang="ts">
/**
 * The Atlas as a list: every record under its group and category, in the registry's order. It is
 * the stage's equivalent for a screen reader and for a phone (where it IS the Plate), and the way
 * to choose a record for Anatomy. Filing is navigation: nothing here says one record needs another.
 */
interface IndexRecord {
	id: string;
	title: string;
	kind: string;
	tier: string;
	maturity: string;
	category: string;
	incoming: number;
	outgoing: number;
	freeStanding: boolean;
}

interface Props {
	groups: { id: string; title: string; categories: { id: string; title: string }[] }[];
	records: IndexRecord[];
	/** Ids the search and filters leave; null when nothing narrows. */
	matches?: string[] | null;
	selected?: string | null;
	recordHref: (id: string) => string;
	/** `filedDegree` holds `{outgoing}` and `{incoming}`. */
	words: { filedEmpty: string; filedDegree: string };
	/** The registry's word for a kind or a maturity, in the page's language. */
	term: (word: string) => string;
}

let { groups, records, matches = null, selected = null, recordHref, words, term }: Props = $props();

const kept = $derived(matches ? new Set(matches) : null);
const filed = $derived.by(() => {
	const byCategory = new Map<string, IndexRecord[]>();
	for (const record of records) {
		if (kept && !kept.has(record.id)) continue;
		byCategory.set(record.category, [...(byCategory.get(record.category) ?? []), record]);
	}
	return groups
		.map((group) => ({
			...group,
			categories: group.categories
				.map((category) => ({ ...category, records: byCategory.get(category.id) ?? [] }))
				.filter((category) => category.records.length > 0),
		}))
		.filter((group) => group.categories.length > 0);
});
</script>

{#if filed.length === 0}
	<p class="empty">{words.filedEmpty}</p>
{/if}
<div class="index">
	{#each filed as group (group.id)}
		<section class="group" aria-labelledby="atlas-index-{group.id}">
			<h3 id="atlas-index-{group.id}">{group.title}</h3>
			{#each group.categories as category (category.id)}
				<div class="category">
					<h4>{category.title} <span class="count">{category.records.length}</span></h4>
					<ul>
						{#each category.records as record (record.id)}
							<li>
								<a
									href={recordHref(record.id)}
									class="{record.kind} {record.tier}"
									class:free={record.freeStanding}
									aria-current={record.id === selected ? 'true' : undefined}
									data-sveltekit-reset="false"
								>
									<span class="mark" aria-hidden="true"></span>
									<span class="title" lang="en">{record.title}</span>
									<span class="meta">
										{record.kind === 'pattern' ? '' : `${term(record.kind)} · `}{term(record.maturity)}{record.freeStanding
											? ''
											: ` · ${words.filedDegree.replace('{outgoing}', String(record.outgoing)).replace('{incoming}', String(record.incoming))}`}
									</span>
								</a>
							</li>
						{/each}
					</ul>
				</div>
			{/each}
		</section>
	{/each}
</div>

<style>
	.index {
		columns: 19rem auto;
		column-gap: var(--spacing-5);
	}
	.group {
		break-inside: avoid-column;
		border: 1px solid var(--color-fg);
		padding: var(--spacing-3);
		margin-bottom: var(--spacing-5);
		background: var(--surface-1);
	}
	h3 {
		margin: 0 0 var(--spacing-2);
		font-family: var(--font-mono, ui-monospace, monospace);
		font-size: var(--text-xs);
		font-weight: 500;
		letter-spacing: 0.2em;
		text-transform: uppercase;
		color: var(--color-heading);
	}
	.category {
		border-top: 1px dashed var(--color-border);
		padding: var(--spacing-2) 0;
	}
	h4 {
		margin: 0 0 var(--spacing-1);
		font-family: var(--font-mono, ui-monospace, monospace);
		font-size: var(--text-xs);
		font-weight: 400;
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--color-muted);
	}
	.count {
		color: var(--color-muted);
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	a {
		display: grid;
		grid-template-columns: 0.9rem minmax(0, 1fr);
		column-gap: var(--spacing-2);
		align-items: center;
		padding: var(--spacing-1) var(--spacing-1);
		color: inherit;
		text-decoration: none;
		min-height: 2rem;
	}
	a:hover,
	a[aria-current] {
		background: color-mix(in srgb, var(--color-fg) 7%, transparent);
	}
	a[aria-current] .title {
		color: var(--color-primary);
	}
	a:focus-visible {
		outline: 2px solid var(--color-primary);
		outline-offset: -2px;
	}
	.mark {
		width: 0.62rem;
		height: 0.62rem;
		border: 1.5px solid var(--color-fg);
		border-radius: 50%;
		justify-self: center;
	}
	.deep .mark {
		background: var(--color-fg);
	}
	.workflow .mark {
		border-radius: 1px;
	}
	.principle .mark {
		border-radius: 0;
		clip-path: polygon(50% 0, 100% 25%, 100% 75%, 50% 100%, 0 75%, 0 25%);
		background: var(--color-fg);
	}
	.free .mark {
		border-color: var(--color-muted);
	}
	.free.deep .mark {
		background: var(--color-muted);
	}
	.title {
		font-size: var(--text-sm);
		font-weight: 500;
		overflow-wrap: anywhere;
	}
	.meta {
		grid-column: 2;
		font-size: var(--text-xs);
		color: var(--color-muted);
	}
	.empty {
		color: var(--color-muted);
		font-size: var(--text-sm);
	}
</style>
