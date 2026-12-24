<script lang="ts">
import { localizeHref } from '#lib/i18n/index.ts';
import { DISCIPLINE_HREFS, type DisciplineHref } from '#lib/nav/disciplines.ts';
import { navItems } from '#lib/nav/nav.ts';
import * as m from '#lib/paraglide/messages.js';

let { current }: { current: DisciplineHref } = $props();

const NUMERALS = ['I', 'II', 'III', 'IV', 'V'] as const;

const stations = DISCIPLINE_HREFS.map((href, index) => {
	const item = navItems.find((entry) => entry.href === href);
	return { href, numeral: NUMERALS[index], icon: item?.icon ?? '', label: item?.label ?? (() => href) };
});
</script>

<nav class="discipline-map" aria-label={m.nav_disciplines()} data-read-aloud-skip>
	<ol>
		{#each stations as station (station.href)}
			<li class:here={station.href === current}>
				<a href={localizeHref(station.href)} aria-current={station.href === current ? 'page' : undefined}>
					<span class="station" aria-hidden="true"><span class={station.icon}></span></span>
					<span class="name"><span class="numeral" aria-hidden="true">{station.numeral}</span> {station.label()}</span>
				</a>
			</li>
		{/each}
	</ol>
</nav>

<style>
	.discipline-map ol {
		position: relative;
		display: grid;
		grid-template-columns: repeat(5, minmax(0, 1fr));
		list-style: none;
		margin: 0 0 var(--spacing-6);
		padding: 0;
	}

	.discipline-map ol::before {
		content: '';
		position: absolute;
		inset-inline: 10%;
		top: 1.125rem;
		border-top: 1px dashed var(--color-border);
	}

	.discipline-map a {
		position: relative;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: var(--spacing-1);
		min-height: 2.75rem;
		padding-inline: var(--spacing-1);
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

	.discipline-map a:hover .station {
		border-color: var(--color-primary);
	}

	.here a {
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
			white-space: nowrap;
		}
		li:not(.here) .name {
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
