<script lang="ts">
import type { InspectorPhrases } from '#lib/showcases/supply/supply-inspector-words.ts';
import { fillPhrase } from '#lib/showcases/supply/supply-phrases.ts';
import type { SupplyCard } from '#lib/showcases/supply/supply-picture.ts';

interface Props {
	card: SupplyCard;
	phrases: InspectorPhrases;
}

let { card, phrases }: Props = $props();

const words = $derived(phrases.words);

const label = $derived(phrases.cardLabel(card));
const prefix = $derived(
	card.state === 'transfer'
		? '↓'
		: card.state === 'revalidation'
			? '⇄'
			: card.state === 'reuse'
				? '↺'
				: card.state === 'failed' && card.place === 'network'
					? '✕'
					: '',
);
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<li
	class="card"
	tabindex="0"
	aria-label={label}
	title={label}
	data-supply-card={card.key}
	data-state={card.state}
	data-kind={card.kind}
	data-evidence={card.evidence}
	data-changed={card.changed ? 'true' : 'false'}
>
	{#if card.arrow}
		<span class="arrow" class:broken={card.state === 'failed'} aria-hidden="true"></span>
	{/if}
	<span class="line">
		{#if prefix}<span class="prefix" aria-hidden="true">{prefix}</span>{/if}
		<span class="item">{phrases.item(card.item)}</span>
	</span>
	<span class="line meta" aria-hidden="true">
		<span class="kind">{words.kinds[card.kind]}</span>
		<span class="state">
			{#if card.state === 'active'}<span class="dot"></span>{/if}
			{words.states[card.state]}
		</span>
		{#if card.bytes !== null && card.bytes > 0}<span>{phrases.bytes(card.bytes)}</span>{/if}
		{#if card.store && card.place === 'storage'}<span>{words.stores[card.store]}</span>{/if}
		{#if card.reused > 0}<span class="reuse">{fillPhrase(words.card.reused, { count: card.reused })}</span>{/if}
		{#if card.work > 0}<span>{fillPhrase(words.card.work, { count: card.work })}</span>{/if}
		{#if card.retryable}<span>{words.card.retry}</span>{/if}
	</span>
	<span class="line meta" aria-hidden="true">
		{#if card.edit}<span class="edit">✎ {fillPhrase(words.card.edit, { edit: words.edits[card.edit] })}</span>{/if}
		<span class="evidence">{card.evidence === 'unknown' ? '? ' : ''}{words.evidence[card.evidence].name}</span>
		{#if card.changed}<span class="changed">{words.card.changed}</span>{/if}
	</span>
</li>

<style>
	.card {
		position: relative;
		display: grid;
		gap: var(--spacing-1);
		padding: var(--spacing-2) var(--spacing-3);
		border: 2px solid var(--color-border);
		border-radius: var(--radius-md);
		background: var(--color-bg);
		color: var(--color-fg);
		font-size: var(--text-fluid-sm);
		min-width: 0;
	}

	.card:focus-visible {
		outline: 2px solid var(--color-primary);
		outline-offset: 2px;
	}

	.card[data-kind='code'] {
		border-top-left-radius: 0;
	}

	.card[data-kind='data'] {
		border-top-right-radius: var(--spacing-3);
	}

	.card[data-evidence='inferred'] {
		border-style: dashed;
	}

	.card[data-evidence='unknown'] {
		border-style: dotted;
		border-color: var(--color-warning);
	}

	.card[data-evidence='simulated'] {
		border-style: double;
		border-width: 4px;
	}

	.card[data-state='not-loaded'] {
		border-style: dashed;
		color: var(--color-muted);
	}

	.card[data-state='transfer'] {
		border-color: var(--color-primary);
	}

	.card[data-state='reuse'] {
		box-shadow: 0 0 0 2px var(--color-success);
	}

	.card[data-state='revalidation'] {
		border-color: var(--color-info);
	}

	.card[data-state='active'] {
		background: var(--color-accent-container);
		color: var(--color-on-accent-container);
	}

	.card[data-state='retained'],
	.card[data-state='hidden'] {
		background: transparent;
		color: var(--color-muted);
	}

	.card[data-state='failed'] {
		border-color: var(--color-error);
		background: var(--color-error-bg);
		color: var(--color-error-fg);
	}

	.line {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: var(--spacing-1) var(--spacing-2);
		min-width: 0;
	}

	.item {
		font-family: var(--font-mono);
		overflow-wrap: anywhere;
	}

	.meta {
		font-size: var(--text-fluid-xs);
	}

	.kind,
	.evidence,
	.changed {
		text-transform: uppercase;
		letter-spacing: 0.04em;
	}

	.changed {
		color: var(--color-primary);
		font-weight: 600;
	}

	.dot {
		display: inline-block;
		width: 0.5rem;
		height: 0.5rem;
		margin-right: var(--spacing-1);
		border-radius: 50%;
		background: var(--color-accent);
	}

	.arrow {
		height: 2px;
		background: var(--color-primary);
		transform-origin: left center;
	}

	.arrow.broken {
		background: repeating-linear-gradient(90deg, var(--color-error) 0 6px, transparent 6px 10px);
	}

	.card[data-state='revalidation'] .arrow {
		background: var(--color-info);
	}

	@media (prefers-reduced-motion: no-preference) {
		.dot {
			animation: supply-pulse 1.6s ease-in-out infinite;
		}

		.card[data-changed='true'] .arrow {
			animation: supply-travel 0.6s ease-out;
		}
	}

	@keyframes supply-pulse {
		50% {
			opacity: 0.35;
		}
	}

	@keyframes supply-travel {
		from {
			transform: scaleX(0);
		}
	}
</style>
