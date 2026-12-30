<script lang="ts">
import { Badge } from '#lib/components/primitives/index.ts';
import type { EditionNews } from '#lib/server/trends/index.ts';
import type { TrendChange } from '#lib/trends/trend-history.ts';
import type { TrendsCopy } from '../page-copy.ts';
import { dayText } from './day-text.ts';

let { news, copy, locale }: { news: EditionNews; copy: TrendsCopy; locale: string } = $props();

const LEVELS_OF: Partial<Record<TrendChange['aspect'], keyof TrendsCopy>> = {
	attention: 'attention',
	maturity: 'maturity',
	availability: 'availability',
	hype: 'hype',
	'forecast-confidence': 'confidence',
	'usable-now': 'finding',
	'independent-evidence': 'finding',
	'concrete-benefit': 'finding',
	'favorable-effort': 'finding',
};

function valueText(aspect: TrendChange['aspect'], value: string): string {
	if (aspect === 'forecast-earliest' || aspect === 'forecast-latest') return dayText(value, locale);
	const levels = LEVELS_OF[aspect];
	return levels ? ((copy[levels] as Record<string, string>)[value] ?? value) : value;
}
</script>

<ul class="changes">
	{#each news.assessments as item (item.id)}
		<li>
			<p class="head">
				<Badge variant={item.cause === 'correction' ? 'warning' : 'default'}>{copy.cause[item.cause]}</Badge>
				<a href="#{item.id}" lang="en">{item.title}</a>
				{#if item.threshold}
					<strong>{copy.threshold[item.threshold]}</strong>
				{:else}
					<span class="muted">{copy.readiness[item.readiness]}</span>
				{/if}
			</p>
			{#if item.explanation}<p lang="en">{item.explanation}</p>{/if}
			{#if item.changes.length > 0}
				<dl>
					{#each item.changes as change (change.aspect)}
						{@const english = change.aspect === 'forecast-statement' ? 'en' : undefined}
						<div>
							<dt>{copy.aspect[change.aspect]}</dt>
							<dd>
								<del lang={english}>{valueText(change.aspect, change.from)}</del>
								<ins lang={english}>{valueText(change.aspect, change.to)}</ins>
							</dd>
						</div>
					{/each}
				</dl>
			{/if}
		</li>
	{/each}
	{#each news.outcomes as outcome (outcome.forecast)}
		<li>
			<p class="head">
				<Badge>{copy.forecast}</Badge>
				<span lang="en">{outcome.statement}</span>
				<strong>{copy.status[outcome.status]}</strong>
			</p>
			<p lang="en">{outcome.basis}</p>
		</li>
	{/each}
</ul>

<style>
	.changes {
		display: grid;
		gap: var(--spacing-3);
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.head {
		display: flex;
		flex-wrap: wrap;
		gap: var(--spacing-1) var(--spacing-3);
		align-items: baseline;
	}
	p {
		max-width: 78ch;
		margin: 0;
	}
	li > p + p {
		margin-top: var(--spacing-1);
	}
	a {
		color: var(--color-primary);
	}
	.muted {
		color: var(--color-muted);
		font-size: var(--text-sm);
	}
	dl {
		margin: var(--spacing-2) 0 0;
		font-size: var(--text-sm);
	}
	dl div {
		display: flex;
		flex-wrap: wrap;
		gap: 0 var(--spacing-3);
	}
	dt {
		min-width: 12rem;
		color: var(--color-muted);
	}
	dd {
		margin: 0;
	}
	del {
		color: var(--color-muted);
	}
	ins {
		font-weight: 600;
		text-decoration: none;
	}
	ins::before {
		content: '→ ';
	}
</style>
