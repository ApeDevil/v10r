<!--
@component
Breadcrumb — the path to the current place, as a `<nav>` landmark with an ordered list.

A crumb with `href` is a link; one with `onselect` is an in-page action (a drill-up in a chart,
a folder in an explorer); the last crumb is the current place (`aria-current="page"` when it is a
page, `"location"` otherwise) and is not interactive.
-->
<script lang="ts">
import * as m from '#lib/paraglide/messages.js';
import { cn } from '#lib/utils/cn.ts';

interface Crumb {
	label: string;
	href?: string;
	onselect?: () => void;
	icon?: string;
}

interface Props {
	crumbs: Crumb[];
	/** `page` for site navigation, `location` for a place inside a view. */
	current?: 'page' | 'location';
	'aria-label'?: string;
	class?: string;
}

let {
	crumbs,
	current = 'location',
	'aria-label': ariaLabel = m.primitives_breadcrumb_label(),
	class: className,
}: Props = $props();
</script>

<nav aria-label={ariaLabel} class={cn('breadcrumb', className)}>
	<ol class="m-0 flex list-none flex-wrap items-center gap-1 p-0 text-fluid-sm">
		{#each crumbs as crumb, i (i)}
			{@const last = i === crumbs.length - 1}
			<li class="inline-flex items-center gap-1">
				{#if last}
					<span class="crumb crumb-current" aria-current={current}>
						{#if crumb.icon}<span class={crumb.icon} aria-hidden="true"></span>{/if}{crumb.label}
					</span>
				{:else if crumb.href}
					<a class="crumb crumb-link" href={crumb.href}>
						{#if crumb.icon}<span class={crumb.icon} aria-hidden="true"></span>{/if}{crumb.label}
					</a>
				{:else}
					<button type="button" class="crumb crumb-link" onclick={crumb.onselect}>
						{#if crumb.icon}<span class={crumb.icon} aria-hidden="true"></span>{/if}{crumb.label}
					</button>
				{/if}
				{#if !last}<span class="i-lucide-chevron-right text-muted" aria-hidden="true"></span>{/if}
			</li>
		{/each}
	</ol>
</nav>

<style>
	.crumb {
		display: inline-flex;
		align-items: center;
		gap: 0.25rem;
		border-radius: var(--radius-sm, 0.25rem);
		padding: 0.125rem 0.25rem;
		font: inherit;
	}

	.crumb-link {
		color: var(--color-muted);
		background: transparent;
		border: 0;
		cursor: pointer;
		text-decoration: none;
	}

	.crumb-link:hover {
		color: var(--color-fg);
		text-decoration: underline;
		text-underline-offset: 3px;
	}

	.crumb-link:focus-visible {
		outline: 2px solid var(--color-primary);
		outline-offset: 1px;
	}

	.crumb-current {
		color: var(--color-fg);
		font-weight: 500;
	}
</style>
