<script lang="ts">
/**
 * The Atlas's perspective selector: five ways of drawing the one ontology, each a link. The same
 * control sits above the stage and above an opened record, so changing perspective is one gesture
 * everywhere.
 */
interface Perspective {
	id: string;
	label: string;
	icon: string;
	question: string;
}

interface Props {
	perspectives: Perspective[];
	current: string;
	hrefOf: (id: string) => string;
}

let { perspectives, current, hrefOf }: Props = $props();
</script>

<nav class="perspectives" aria-label="Atlas perspectives">
	{#each perspectives as perspective, index (perspective.id)}
		<a
			href={hrefOf(perspective.id)}
			title={perspective.question}
			aria-current={perspective.id === current ? 'page' : undefined}
			data-perspective={perspective.id}
			data-sveltekit-noscroll
			data-sveltekit-keepfocus
		>
			<span class="plate-number" aria-hidden="true">{['I', 'II', 'III', 'IV', 'V'][index]}</span>
			<span class="{perspective.icon} icon" aria-hidden="true"></span>
			<span class="name">{perspective.label}</span>
		</a>
	{/each}
</nav>

<style>
	.perspectives {
		display: flex;
		border: 1px solid var(--color-fg);
		border-radius: var(--radius-sm);
		background: var(--surface-1);
		overflow-x: auto;
		max-width: 100%;
	}
	a {
		position: relative;
		display: flex;
		align-items: center;
		gap: var(--spacing-2);
		padding: var(--spacing-2) var(--spacing-4);
		color: var(--color-body);
		text-decoration: none;
		font-size: var(--text-sm);
		white-space: nowrap;
		transition:
			background-color var(--duration-fast) var(--ease-default),
			color var(--duration-fast) var(--ease-default);
	}
	a + a {
		border-left: 1px solid var(--color-border);
	}
	a:hover {
		background: color-mix(in srgb, var(--color-fg) 6%, transparent);
	}
	a:focus-visible {
		outline: 2px solid var(--color-primary);
		outline-offset: -2px;
	}
	a[aria-current] {
		background: var(--color-fg);
		color: var(--color-bg);
	}
	.plate-number {
		font-family: var(--font-mono, ui-monospace, monospace);
		font-size: var(--text-xs);
		letter-spacing: 0.08em;
		opacity: 0.6;
		min-width: 1.4em;
	}
	.icon {
		font-size: 1rem;
	}
	.name {
		font-weight: 600;
		letter-spacing: 0.02em;
	}
	@media (max-width: 720px) {
		a {
			padding: var(--spacing-2) var(--spacing-3);
		}
		.plate-number {
			display: none;
		}
		/* A phone shows the five as icons and names only the current one (the rest keep their names for a screen reader). */
		a:not([aria-current]) .name {
			position: absolute;
			width: 1px;
			height: 1px;
			overflow: hidden;
			clip-path: inset(50%);
			white-space: nowrap;
		}
	}
</style>
