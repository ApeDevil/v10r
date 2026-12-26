<script lang="ts">
import { createScrollSpy } from '#lib/components/composites/nav-section/index.ts';
import * as m from '#lib/paraglide/messages.js';

interface Section {
	id: string;
	label: string;
	nested?: boolean;
}

let { sections, heading = m.showcase_sections_heading() }: { sections: Section[]; heading?: string } = $props();

const spy = createScrollSpy(() => sections.map(({ id }) => id));

let listElement = $state<HTMLElement>();

$effect(() => {
	if (!spy.current || !listElement) return;
	const active = listElement.querySelector<HTMLElement>('li.active');
	if (!active) return;
	const top = active.offsetTop;
	const bottom = top + active.offsetHeight;
	if (top < listElement.scrollTop) listElement.scrollTop = top;
	else if (bottom > listElement.scrollTop + listElement.clientHeight)
		listElement.scrollTop = bottom - listElement.clientHeight;
});
</script>

<nav class="section-list" aria-label={heading} bind:this={listElement}>
	<p>{heading}</p>
	<ul>
		{#each sections as section (section.id)}
			<li class:nested={section.nested} class:active={spy.current === section.id}>
				<a href={`#${section.id}`} aria-current={spy.current === section.id ? 'true' : undefined}>{section.label}</a>
			</li>
		{/each}
	</ul>
</nav>

<style>
	.section-list {
		margin-bottom: var(--spacing-6);
		font-size: var(--text-sm);
	}

	p {
		margin: 0 0 var(--spacing-3);
		font-size: var(--text-xs);
		font-weight: 600;
		text-transform: uppercase;
		letter-spacing: 0.05em;
		color: var(--color-muted);
	}

	ul {
		display: flex;
		flex-wrap: wrap;
		gap: var(--spacing-2) var(--spacing-4);
		list-style: none;
		margin: 0;
		padding: 0;
	}

	a {
		display: block;
		overflow-wrap: anywhere;
		color: var(--color-muted);
		transition: color var(--duration-fast);
	}

	a:hover {
		color: var(--color-primary);
	}

	@media (min-width: 900px) {
		:global(:has(> .section-list)) {
			display: grid;
			grid-template-columns: minmax(0, 1fr) 14rem;
			column-gap: var(--spacing-7);
			align-items: start;
		}

		:global(:has(> .section-list) > *) {
			grid-column: 1;
		}

		.section-list {
			grid-column: 2;
			grid-row: 1 / span 99;
			position: sticky;
			top: var(--spacing-6);
			margin: 0;
			max-height: calc(100dvh - 2 * var(--spacing-6));
			overflow: hidden auto;
			overscroll-behavior: contain;
		}

		ul {
			flex-flow: column;
			gap: 0;
		}

		li {
			border-left: 1px solid var(--color-border);
			padding: var(--spacing-2) 0 var(--spacing-2) var(--spacing-4);
			transition: border-color var(--duration-fast);
		}

		a {
			text-decoration: none;
		}

		.nested a {
			padding-left: var(--spacing-4);
		}

		.active {
			border-left-color: var(--color-primary);
		}

		.active a {
			color: var(--color-primary);
			font-weight: 500;
		}
	}
</style>
