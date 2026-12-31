<script lang="ts">
interface Station {
	href: string;
	label: string;
	icon: string;
}

interface Props {
	stations: readonly Station[];
	current: string;
	label: string;
}

let { stations, current, label }: Props = $props();
</script>

<nav class="station-row" class:crowded={stations.length > 4} aria-label={label} data-read-aloud-skip>
	<ol>
		{#each stations as station (station.href)}
			{@const here = station.href === current}
			<li class:here>
				<a href={station.href} aria-current={here ? 'page' : undefined}>
					<span class="{station.icon} icon" aria-hidden="true"></span>
					<span class="name">{station.label}</span>
				</a>
			</li>
		{/each}
	</ol>
</nav>

<style>
	.station-row {
		margin-block: var(--spacing-4) var(--spacing-5);
	}

	ol {
		display: flex;
		gap: var(--spacing-1);
		list-style: none;
		margin: 0;
		padding: var(--spacing-1);
		border: 1px solid var(--color-border);
		border-radius: var(--radius-lg);
		background: var(--surface-1);
	}

	li {
		flex: 1 1 0;
		min-width: 0;
	}

	a {
		position: relative;
		display: flex;
		align-items: center;
		justify-content: center;
		gap: var(--spacing-2);
		min-height: 2.75rem;
		padding: var(--spacing-1) var(--spacing-2);
		border-radius: var(--radius-md);
		color: var(--color-body);
		font-size: var(--text-fluid-sm);
		font-weight: 500;
		line-height: 1.2;
		text-align: center;
		text-decoration: none;
		transition:
			background var(--duration-fast) ease-out,
			color var(--duration-fast) ease-out;
	}

	a:hover {
		background: color-mix(in srgb, var(--color-primary) 12%, transparent);
		color: var(--color-fg);
	}

	a:focus-visible {
		outline: 2px solid var(--color-primary);
		outline-offset: 2px;
	}

	.here a {
		background: var(--color-primary);
		color: var(--color-on-primary);
	}

	.icon {
		flex-shrink: 0;
		font-size: 1.25rem;
	}

	.name {
		min-width: 0;
		overflow-wrap: anywhere;
		hyphens: auto;
	}

	@media (max-width: 640px) {
		.station-row:not(.crowded) li {
			flex: 1 1 auto;
			min-width: min-content;
		}
		.station-row:not(.crowded) .name {
			overflow-wrap: break-word;
		}
		.station-row:not(.crowded) a {
			flex-direction: column;
			gap: var(--spacing-1);
			padding-inline: var(--spacing-1);
			font-size: var(--text-fluid-xs);
		}

		.crowded .here {
			flex: 0 1 auto;
		}
		.crowded .here a {
			padding-inline: var(--spacing-3);
		}
		.crowded li:not(.here) .name {
			position: absolute;
			clip-path: inset(50%);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		a {
			transition: none;
		}
	}
</style>
