<!--
@component
TableHeaderCell — a column header. With `onsort` it is a sortable header: the label becomes a
button, the cell carries `aria-sort`, and the icon shows the direction (idle columns show a
neutral up-down icon).
-->
<script lang="ts">
import type { Snippet } from 'svelte';
import type { HTMLThAttributes } from 'svelte/elements';
import { cn } from '#lib/utils/cn.ts';

interface Props extends HTMLThAttributes {
	children?: Snippet;
	class?: string;
	/** The column's sort state; set with `onsort`. */
	sort?: 'ascending' | 'descending' | 'none';
	/** Makes the header a sort control. */
	onsort?: () => void;
}

let { children, class: className, sort = 'none', onsort, ...rest }: Props = $props();
</script>

<th
	class={cn(
		'h-12 px-4 text-left align-middle font-medium text-muted',
		'[&:has([role=checkbox])]:pr-0',
		className
	)}
	aria-sort={onsort ? sort : undefined}
	{...rest}
>
	{#if onsort}
		<button type="button" class="sort-header" class:sorted={sort !== 'none'} onclick={onsort}>
			{#if children}{@render children()}{/if}
			<span
				class={cn(
					'sort-icon',
					sort === 'ascending' ? 'i-lucide-chevron-up' : sort === 'descending' ? 'i-lucide-chevron-down' : 'i-lucide-chevrons-up-down idle',
				)}
				aria-hidden="true"
			></span>
		</button>
	{:else if children}
		{@render children()}
	{/if}
</th>

<style>
	.sort-header {
		display: inline-flex;
		align-items: center;
		gap: 0.25rem;
		background: none;
		border: none;
		padding: 0;
		font: inherit;
		color: inherit;
		cursor: pointer;
		font-weight: 600;
		white-space: nowrap;
	}

	.sort-header:hover,
	.sort-header.sorted {
		color: var(--color-primary);
	}

	.sort-header:focus-visible {
		outline: 2px solid var(--color-primary);
		outline-offset: 2px;
		border-radius: 2px;
	}

	.sort-icon {
		width: 0.875rem;
		height: 0.875rem;
		flex-shrink: 0;
	}

	.sort-icon.idle {
		opacity: 0.4;
	}

	.sort-header:hover .sort-icon.idle {
		opacity: 0.7;
	}
</style>
