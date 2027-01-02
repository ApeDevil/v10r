<script lang="ts">
import SelectableCard from '#lib/components/primitives/selectable-card/SelectableCard.svelte';
import type { PageData } from '../$types';

let { words, questions, standings, kinds }: PageData['copy']['map'] = $props();

const KIND_ICONS = {
	browser: 'i-lucide-globe',
	store: 'i-lucide-database',
	'outside-service': 'i-lucide-cloud',
	'incoming-call': 'i-lucide-webhook',
	agent: 'i-lucide-bot',
	'own-service': 'i-lucide-server',
	'name-lookup': 'i-lucide-search',
};
const STANDING_ICONS = {
	enforced: 'i-lucide-shield-check',
	decided: 'i-lucide-circle-dot',
	weak: 'i-lucide-triangle-alert',
	missing: 'i-lucide-x',
	unknown: 'i-lucide-circle-help',
	stated: 'i-lucide-circle-dot',
	measured: 'i-lucide-shield-check',
};
const LEGEND = ['enforced', 'decided', 'weak', 'missing', 'unknown'] as const;
const CONTRACTS_IN_THE_CODE = 'https://github.com/ApeDevil/v10r/tree/main/src/lib/server/crossings';

// svelte-ignore state_referenced_locally
let picked = $state(kinds[0].kind);
// svelte-ignore state_referenced_locally
let unfolded = $state<string | null>(kinds[0].crossings[0].id);
const shown = $derived(kinds.find(({ kind }) => kind === picked) ?? kinds[0]);

function pick({ kind, crossings }: (typeof kinds)[number]) {
	picked = kind;
	unfolded = crossings[0].id;
}
</script>

{#snippet mark(standing: keyof typeof STANDING_ICONS)}
	<span class="{STANDING_ICONS[standing]} mark" data-standing={standing} aria-hidden="true"></span>
{/snippet}

<h2 id="map">{words.heading}</h2>
<p>{words.intro}</p>

<div class="kinds" role="group" aria-label={words.kinds}>
	{#each kinds as entry (entry.kind)}
		<SelectableCard selected={entry.kind === shown.kind} onclick={() => pick(entry)}>
			<span class="named">
				<span class="{KIND_ICONS[entry.kind]} mark" aria-hidden="true"></span>
				<strong>{entry.name}</strong>
				<span class="count">{entry.crossings.length}</span>
			</span>
		</SelectableCard>
	{/each}
</div>

<ul class="legend">
	{#each LEGEND as standing (standing)}<li>{@render mark(standing)}{standings[standing]}</li>{/each}
</ul>

<div class="crossings" data-kind={shown.kind}>
	{#each shown.crossings as crossing (crossing.id)}
		<details
			open={crossing.id === unfolded}
			ontoggle={({ currentTarget }) => {
				if (currentTarget.open) unfolded = crossing.id;
				else if (unfolded === crossing.id) unfolded = null;
			}}
		>
			<summary>
				<span class="i-lucide-chevron-down chevron" aria-hidden="true"></span>
				<span class="label" lang="en">{crossing.label}</span>
				<span class="strip" aria-hidden="true">
					{#each crossing.answers as { question, standing } (question)}{@render mark(standing)}{/each}
					{@render mark(crossing.keyExchange.standing)}
				</span>
			</summary>
			{#if crossing.id === unfolded}
				<div class="contract">
					<p lang="en">{crossing.from} <span aria-hidden="true">→</span> {crossing.to}</p>
					<p><strong>{words.carries}:</strong> <span lang="en">{crossing.carries}</span></p>
					<dl>
						{#each crossing.answers as { question, standing, answer, gap } (question)}
							<dt>{questions[question]}</dt>
							<dd data-question={question}>
								<span class="standing">{@render mark(standing)}{standings[standing]}</span>
								{#if answer}<span lang="en">{answer}</span>{/if}
								{#if gap}<span><strong>{words.gap}:</strong> <span lang="en">{gap}</span></span>{/if}
							</dd>
						{/each}
						<dt>{words.keyExchange}</dt>
						<dd data-question="key-exchange">
							<span class="standing">
								{@render mark(crossing.keyExchange.standing)}{standings[crossing.keyExchange.standing]}{'day' in crossing.keyExchange ? `, ${crossing.keyExchange.day}` : ''}
							</span>
							{#if 'answer' in crossing.keyExchange}
								<span lang="en">{crossing.keyExchange.answer}</span>
							{:else}
								<span>{crossing.keyExchange.gap}</span>
							{/if}
						</dd>
					</dl>
				</div>
			{/if}
		</details>
	{/each}
</div>

<p class="quiet">{words.language} <a href={CONTRACTS_IN_THE_CODE} rel="noopener">{words.source}</a></p>

<style>
	.kinds {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 11rem), 1fr));
		gap: var(--spacing-2);
	}

	.named,
	.legend,
	.legend li,
	summary,
	.standing {
		display: flex;
		align-items: center;
		gap: var(--spacing-2);
	}

	.named {
		min-height: 1.5rem;
	}

	.count {
		margin-inline-start: auto;
		color: var(--color-muted);
	}

	.legend {
		flex-wrap: wrap;
		gap: var(--spacing-1) var(--spacing-4);
		margin: 0;
		padding: 0;
		font-size: var(--text-fluid-sm);
		list-style: none;
	}

	.mark {
		flex: none;
		font-size: 1.1em;
		color: var(--color-muted);
	}

	.mark[data-standing='enforced'],
	.mark[data-standing='measured'] {
		color: var(--color-success);
	}

	.mark[data-standing='weak'] {
		color: var(--color-warning-fg);
	}

	.mark[data-standing='missing'] {
		color: var(--color-error);
	}

	.crossings {
		border-block-start: 1px solid var(--e1-border);
	}

	details {
		border-block-end: 1px solid var(--e1-border);
	}

	summary {
		flex-wrap: wrap;
		min-height: 2.75rem;
		padding-block: var(--spacing-2);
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

	.chevron {
		flex: none;
		transition: rotate var(--duration-fast);
	}

	details[open] .chevron {
		rotate: 180deg;
	}

	.label {
		flex: 1 1 10rem;
		font-weight: 600;
	}

	.strip {
		display: flex;
		gap: var(--spacing-1);
	}

	.strip :last-child {
		margin-inline-start: var(--spacing-2);
	}

	.contract {
		display: grid;
		gap: var(--spacing-2);
		padding-block-end: var(--spacing-4);
		padding-inline-start: 1.5rem;
	}

	dl {
		display: grid;
		grid-template-columns: minmax(10rem, 1fr) 3fr;
		gap: var(--spacing-3);
		margin: 0;
	}

	dt {
		font-weight: 600;
	}

	dd {
		display: grid;
		gap: var(--spacing-1);
		margin: 0;
	}

	.standing {
		font-size: var(--text-fluid-sm);
	}

	.quiet {
		font-size: var(--text-fluid-sm);
		color: var(--color-muted);
	}

	a {
		color: var(--color-primary);
	}

	@media (max-width: 40rem) {
		dl {
			grid-template-columns: minmax(0, 1fr);
			gap: var(--spacing-1);
		}

		dd {
			margin-block-end: var(--spacing-3);
		}

		.contract {
			padding-inline-start: 0;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.chevron {
			transition: none;
		}
	}
</style>
