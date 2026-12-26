<script lang="ts">
import { localizeHref } from '#lib/i18n/index.ts';

interface Props {
	card: { id: string; title: string; plain: string; plate: string; live: string | null };
	plates: string;
	maturity: string;
	seeLive: string;
	use: string;
}

let { card, plates, maturity, seeLive, use }: Props = $props();
const href = $derived(localizeHref(`/docs/pattern-library/${card.id}`));
</script>

<article>
	<svg viewBox="0 0 200 88" aria-hidden="true"><use href="{plates}#{card.plate}" /></svg>
	<h3 lang="en"><a class="focus-ring" {href}>{card.title}</a></h3>
	<p lang="en">{card.plain}</p>
	<p class="maturity">{maturity}</p>
	<p class="actions">
		{#if card.live}<a class="focus-ring" href={localizeHref(card.live)} aria-label="{seeLive}: {card.title}">{seeLive}</a>{/if}
		<a class="focus-ring" href="{href}#use-it" aria-label="{use}: {card.title}">{use}</a>
	</p>
</article>

<style>
	article {
		display: grid;
		grid-template-rows: auto auto 1fr auto auto;
		gap: var(--spacing-2);
		padding: var(--spacing-4);
		border: 1px solid var(--color-border);
		border-radius: var(--radius-lg);
		background: var(--surface-1);
	}

	svg {
		width: 100%;
		max-height: 5.5rem;
	}

	@media (max-width: 639px) {
		article {
			grid-template-columns: 5rem minmax(0, 1fr);
			column-gap: var(--spacing-4);
		}

		svg {
			grid-row: 1 / 3;
			align-self: start;
		}

		.maturity,
		.actions {
			grid-column: 2;
		}
	}

	h3,
	p {
		margin: 0;
	}

	h3 {
		font-size: var(--text-base);
		font-weight: 600;
		overflow-wrap: anywhere;
	}

	h3 a {
		color: var(--color-fg);
		text-decoration: none;
	}

	h3 a:hover {
		color: var(--color-primary);
	}

	p {
		font-size: var(--text-sm);
		line-height: 1.5;
	}

	.maturity {
		color: var(--color-muted);
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 0 var(--spacing-5);
	}

	.actions a {
		display: inline-flex;
		align-items: center;
		min-height: 2.75rem;
		color: var(--color-primary);
		text-underline-offset: 0.2em;
	}
</style>
