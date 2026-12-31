<script lang="ts">
interface Station {
	href: string;
	label: string;
	icon: string;
	numeral?: string;
}

interface Props {
	stations: readonly Station[];
	current: string;
	label: string;
	sticky?: boolean;
}

let { stations, current, label, sticky = false }: Props = $props();
</script>

<nav class="station-row" class:sticky class:numbered={stations[0]?.numeral} aria-label={label} data-read-aloud-skip>
	<ol>
		{#each stations as station (station.href)}
			{@const here = station.href === current}
			<li class:here>
				<a href={station.href} aria-current={here ? (station.href.startsWith('#') ? 'location' : 'page') : undefined}>
					<span class="station" aria-hidden="true"><span class={station.icon}></span></span>
					<span class="name">{#if station.numeral}<span class="numeral" aria-hidden="true">{station.numeral}</span>{' '}{/if}{station.label}</span>
				</a>
			</li>
		{/each}
	</ol>
</nav>

<style>
	.station-row {
		z-index: 5;
		margin: calc(-1 * var(--spacing-4)) calc(-1 * var(--page-gutter)) 0;
		padding-inline: var(--page-gutter);
		border-bottom: 1px solid var(--color-border);
		background: var(--color-bg);
	}

	.sticky {
		position: sticky;
		top: 0;
	}

	.station-row ol {
		position: relative;
		display: grid;
		grid-auto-flow: column;
		grid-auto-columns: minmax(0, 1fr);
		list-style: none;
		margin: 0;
		padding: 0;
	}

	.numbered ol::before {
		content: '';
		position: absolute;
		inset-inline: 10%;
		top: calc(var(--spacing-2) + 1.125rem);
		border-top: 1px dashed var(--color-border);
	}

	.station-row a {
		position: relative;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: var(--spacing-1);
		min-height: 2.75rem;
		padding: var(--spacing-2) var(--spacing-1);
		border-bottom: 3px solid transparent;
		color: var(--color-muted);
		text-align: center;
		text-decoration: none;
	}

	.station {
		display: grid;
		place-items: center;
		width: 2.25rem;
		height: 2.25rem;
		border: 1px solid var(--color-border);
		border-radius: var(--radius-full);
		background: var(--color-bg);
		transition: border-color var(--duration-fast) ease-out;
	}

	.name {
		font-size: var(--text-fluid-xs);
		line-height: 1.3;
		max-width: 100%;
		overflow-wrap: anywhere;
		hyphens: auto;
	}

	.numeral {
		font-family: var(--font-mono, ui-monospace, monospace);
	}

	.station-row a:hover .station {
		border-color: var(--color-primary);
	}

	.station-row a:focus-visible {
		outline: 2px solid var(--color-primary);
		outline-offset: -2px;
	}

	.here a {
		border-bottom-color: var(--color-primary);
		background: linear-gradient(to top, color-mix(in srgb, var(--color-primary) 14%, transparent), transparent);
		color: var(--color-fg);
		font-weight: 600;
	}

	.here .station {
		border-color: var(--color-primary);
		background: var(--color-primary);
		color: var(--color-on-primary);
	}

	@media (max-width: 480px) {
		.numeral {
			display: none;
		}
		.name {
			max-width: none;
			white-space: nowrap;
		}
		ol:has(> li:nth-child(5)) li:first-child .name {
			align-self: flex-start;
		}
		ol:has(> li:nth-child(5)) li:last-child .name {
			align-self: flex-end;
		}
		ol:has(> li:nth-child(5)) li:not(.here) .name {
			position: absolute;
			clip-path: inset(50%);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.station {
			transition: none;
		}
	}
</style>
