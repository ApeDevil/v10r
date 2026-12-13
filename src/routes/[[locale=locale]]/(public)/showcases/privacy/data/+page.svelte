<script lang="ts">
import { Tag } from '#lib/components/primitives/tag/index.ts';
import * as m from '#lib/paraglide/messages.js';

let { data } = $props();
const categories = $derived(data.categories);
</script>
<div class="data-page">
	<header class="lede">
		<h2>{m.showcase_privacy_data_heading()}</h2>
		<p>
			Five categories. The first applies to every visitor; the others only kick in when you explicitly opt in,
			send feedback, check a name, or sign in.
		</p>
	</header>

	<nav class="anchor-nav" aria-label="Data categories">
		{#each categories as cat}
			<a href="#{cat.id}" class="anchor-link">
				<span class="anchor-icon {cat.icon}" aria-hidden="true"></span>
				{cat.title.split(' ').slice(0, 3).join(' ')}
			</a>
		{/each}
	</nav>

	{#each categories as cat}
		<section id={cat.id} class="category">
			<header class="category-head">
				<span class="category-icon {cat.icon}" aria-hidden="true"></span>
				<div class="category-title-block">
					<h3>{cat.title}</h3>
					<p class="category-when">{cat.when}</p>
				</div>
				<div class="basis-tag">
					<Tag variant="default" size="sm">
						{cat.basis.article}
					</Tag>
					<span class="basis-label">{cat.basis.label}</span>
				</div>
			</header>

			<div class="field-table-wrapper">
				<table class="field-table">
					<thead>
						<tr>
							<th>{m.showcase_privacy_data_col_field()}</th>
							<th>{m.showcase_privacy_data_col_type()}</th>
							<th>{m.showcase_privacy_data_col_example()}</th>
						</tr>
					</thead>
					<tbody>
						{#each cat.rows as row}
							<tr>
								<td><code class="field-name">{row.field}</code></td>
								<td><code class="field-type">{row.type}</code></td>
								<td>
									{#if row.example}<code class="field-example">{row.example}</code>{/if}
									{#if row.example && row.note}<br />{/if}
									{#if row.note}<span class="field-note">{row.note}</span>{/if}
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>

			{#if cat.notes}
				<ul class="category-notes">
					{#each cat.notes as note}
						<li>{note}</li>
					{/each}
				</ul>
			{/if}
		</section>
	{/each}

	<aside class="cross-link">
		<span class="i-lucide-arrow-right" aria-hidden="true"></span>
		<p>
			Want to verify in real time? See <a href="/showcases/analytics/privacy">Analytics → Privacy</a> for live
			counts of nullable fields per consent tier, or <a href="/showcases/analytics/my-data">My Data</a> to inspect
			what's recorded against your own visitor ID.
		</p>
	</aside>
</div>

<style>
	.data-page {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-7);
	}

	.lede h2 {
		margin: 0 0 var(--spacing-2) 0;
		font-size: var(--text-fluid-xl);
		font-weight: 600;
		color: var(--color-fg);
	}

	.lede p {
		margin: 0;
		max-width: 65ch;
		font-size: var(--text-fluid-base);
		color: var(--color-muted);
		line-height: 1.6;
	}

	.anchor-nav {
		display: flex;
		flex-wrap: wrap;
		gap: var(--spacing-2);
		padding: var(--spacing-3);
		border: 1px solid var(--color-border);
		border-radius: var(--radius-lg);
		background: var(--surface-1);
	}

	.anchor-link {
		display: inline-flex;
		align-items: center;
		gap: var(--spacing-2);
		padding: var(--spacing-2) var(--spacing-3);
		border-radius: var(--radius-md);
		font-size: var(--text-fluid-sm);
		color: var(--color-fg);
		text-decoration: none;
		transition: background-color 150ms;
	}

	.anchor-link:hover {
		background: var(--color-subtle);
	}

	.anchor-icon {
		width: 1rem;
		height: 1rem;
		color: var(--color-primary);
	}

	.category {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-4);
		padding: var(--spacing-6);
		border: 1px solid var(--color-border);
		border-radius: var(--radius-lg);
		background: var(--surface-1);
		scroll-margin-top: var(--spacing-7);
	}

	.category-head {
		display: grid;
		grid-template-columns: auto 1fr auto;
		gap: var(--spacing-4);
		align-items: start;
	}

	@media (max-width: 640px) {
		.category-head {
			grid-template-columns: auto 1fr;
		}

		.basis-tag {
			grid-column: 1 / -1;
		}
	}

	.category-icon {
		width: 1.5rem;
		height: 1.5rem;
		color: var(--color-primary);
	}

	.category-title-block h3 {
		margin: 0 0 var(--spacing-1) 0;
		font-size: var(--text-fluid-lg);
		font-weight: 600;
		color: var(--color-fg);
	}

	.category-when {
		margin: 0;
		font-size: var(--text-fluid-sm);
		color: var(--color-muted);
		line-height: 1.5;
	}

	.basis-tag {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-1);
		align-items: flex-end;
	}

	.basis-label {
		font-size: var(--text-fluid-xs);
		color: var(--color-muted);
		font-weight: 500;
	}

	.field-table-wrapper {
		overflow-x: auto;
		border-radius: var(--radius-md);
		border: 1px solid var(--color-border);
	}

	.field-table {
		width: 100%;
		border-collapse: collapse;
		font-size: var(--text-fluid-sm);
	}

	.field-table thead {
		background: var(--color-subtle);
	}

	.field-table th {
		text-align: left;
		padding: var(--spacing-3) var(--spacing-4);
		font-weight: 600;
		font-size: var(--text-fluid-xs);
		color: var(--color-muted);
		text-transform: uppercase;
		letter-spacing: 0.04em;
		border-bottom: 1px solid var(--color-border);
	}

	.field-table td {
		padding: var(--spacing-3) var(--spacing-4);
		border-bottom: 1px solid var(--color-border);
		vertical-align: top;
		color: var(--color-fg);
		line-height: 1.5;
	}

	.field-table tr:last-child td {
		border-bottom: none;
	}

	.field-name {
		font-family: ui-monospace, monospace;
		font-weight: 600;
		color: var(--color-fg);
	}

	.field-type {
		font-family: ui-monospace, monospace;
		color: var(--color-muted);
		font-size: 0.92em;
	}

	.field-example {
		font-family: ui-monospace, monospace;
		color: var(--color-fg);
		font-size: 0.92em;
		padding: 0.1em 0.35em;
		border-radius: var(--radius-sm);
		background: var(--color-subtle);
	}

	.field-note {
		display: inline-block;
		margin-top: var(--spacing-1);
		font-size: var(--text-fluid-xs);
		color: var(--color-muted);
		line-height: 1.5;
	}

	.category-notes {
		margin: 0;
		padding-left: var(--spacing-5);
		font-size: var(--text-fluid-sm);
		color: var(--color-muted);
		line-height: 1.6;
	}

	.category-notes li + li {
		margin-top: var(--spacing-1);
	}

	.cross-link {
		display: flex;
		gap: var(--spacing-3);
		align-items: flex-start;
		padding: var(--spacing-4) var(--spacing-5);
		border-radius: var(--radius-lg);
		background: var(--color-subtle);
		border: 1px solid var(--color-border);
	}

	.cross-link span {
		flex-shrink: 0;
		width: 1.125rem;
		height: 1.125rem;
		margin-top: 0.15rem;
		color: var(--color-primary);
	}

	.cross-link p {
		margin: 0;
		font-size: var(--text-fluid-sm);
		color: var(--color-fg);
		line-height: 1.6;
	}

	.cross-link a {
		color: var(--color-primary);
		text-decoration: underline;
		text-underline-offset: 0.2em;
	}
</style>
