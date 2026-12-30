<script lang="ts">
import type { AssessedTrend } from '#lib/server/trends/index.ts';
import type { TrendsCopy } from '../page-copy.ts';

let { trends, copy }: { trends: AssessedTrend[]; copy: TrendsCopy } = $props();

const MATURITIES = ['established', 'released', 'experimental', 'research'] as const;
const ATTENTIONS = ['low', 'moderate', 'high'] as const;

const at = (maturity: string, attention: string) =>
	trends.filter(
		({ entry: { assessment } }) => assessment.maturity.level === maturity && assessment.attention.level === attention,
	);
</script>

<table>
	<thead>
		<tr>
			<td></td>
			{#each ATTENTIONS as attention (attention)}<th scope="col">{copy.attention[attention]}</th>{/each}
		</tr>
	</thead>
	<tbody>
		{#each MATURITIES as maturity (maturity)}
			<tr>
				<th scope="row">{copy.maturity[maturity]}</th>
				{#each ATTENTIONS as attention (attention)}
					{@const here = at(maturity, attention)}
					<td data-filled={here.length > 0 ? 'true' : undefined}>
						{#if here.length > 0}
							<ul>
								{#each here as { id, entry } (id)}
									<li><a href="#{id}" lang="en">{entry.assessment.title}</a></li>
								{/each}
							</ul>
						{:else}
							<span class="empty">{copy.mapEmpty}</span>
						{/if}
					</td>
				{/each}
			</tr>
		{/each}
	</tbody>
</table>

<style>
	table {
		width: 100%;
		table-layout: fixed;
		border-collapse: collapse;
		font-size: var(--text-sm);
	}
	th,
	td {
		padding: var(--spacing-2);
		border: 1px solid var(--color-border);
		text-align: start;
		vertical-align: top;
		overflow-wrap: break-word;
		hyphens: auto;
	}
	th {
		font-weight: 600;
		color: var(--color-heading);
	}
	thead td {
		border: 0;
	}
	td[data-filled] {
		background: color-mix(in srgb, var(--color-primary) 8%, transparent);
	}
	ul {
		display: grid;
		gap: var(--spacing-2);
		margin: 0;
		padding: 0;
		list-style: none;
	}
	a {
		color: var(--color-primary);
	}
	.empty {
		color: var(--color-muted);
	}
	@media (max-width: 640px) {
		table {
			font-size: var(--text-xs);
		}
		th,
		td {
			padding: var(--spacing-1);
		}
		thead td {
			width: 29%;
		}
	}
</style>
