<script lang="ts">
import type { Snippet } from 'svelte';
import type { HTMLAttributes } from 'svelte/elements';
import { localizeHref } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { cn } from '#lib/utils/cn.ts';

interface Sublink {
	label: string;
	href: string;
	needsAccount?: boolean;
}

interface Props extends HTMLAttributes<HTMLDivElement> {
	href: string;
	title: string;
	description?: string;
	icon?: string;
	/** `<sprite url>#<symbol>` of a 200 × 88 drawing, shown in place of the icon. */
	plate?: string;
	sublinks?: Sublink[];
	children?: Snippet;
	class?: string;
}

let { href, title, description, icon, plate, sublinks, children, class: className, ...rest }: Props = $props();
</script>

<div
	class={cn(
		'card-wrapper',
		'relative',
		'flex flex-col gap-3',
		'px-fluid-4 py-fluid-5',
		'bg-surface-1 border border-border rounded-card',
		'transition-all duration-fast',
		className
	)}
	data-plate={plate ? '' : undefined}
	{...rest}
>
	{#if plate}
		<svg class="plate" viewBox="0 0 200 88" aria-hidden="true"><use href={plate} /></svg>
	{:else if icon}
		<span class="{icon} text-3xl text-primary shrink-0" aria-hidden="true"></span>
	{/if}

	{#if children}
		{@render children()}
	{:else}
		<a href={localizeHref(href)} class="card-link no-underline">
			<h2 class="card-title font-medium text-fg m-0">{title}</h2>
			{#if description}
				<p class="text-sm text-muted m-0 mt-3">{description}</p>
			{/if}
		</a>
	{/if}

	{#if sublinks?.length}
		<div class="flex flex-wrap gap-x-2 gap-y-1 text-xs -mx-2">
			{#each sublinks as sublink}
				<a href={localizeHref(sublink.href)} class="sublink">
					<span class="i-lucide-arrow-right sublink-icon" aria-hidden="true"></span>{sublink.label}
					{#if sublink.needsAccount}
						<span class="i-lucide-lock sublink-icon" role="img" aria-label={m.composites_link_card_needs_account()}></span>
					{/if}
				</a>
			{/each}
		</div>
	{/if}
</div>

<style>
	.plate {
		display: block;
		width: 100%;
		height: auto;
		aspect-ratio: 200 / 88;
	}

	@media (max-width: 640px) {
		.card-wrapper[data-plate] {
			display: block;
			contain: layout;
		}

		.plate {
			float: left;
			width: 42%;
			margin: 0 var(--spacing-3) var(--spacing-2) 0;
		}
	}

	/* Stretched link: title anchor covers the entire card */
	.card-link::after {
		content: '';
		position: absolute;
		inset: 0;
		border-radius: var(--radius-card);
	}

	.card-link:focus-visible {
		outline: none;
	}

	.card-link:focus-visible::after {
		outline: 2px solid var(--color-primary);
		outline-offset: 2px;
	}

	.card-wrapper:hover {
		border-color: var(--color-primary);
		box-shadow: var(--shadow-md);
		transform: translateY(-2px);
	}

	:global(.dark) .card-wrapper:hover {
		box-shadow: 0 0 20px color-mix(in srgb, var(--color-primary) 30%, transparent),
			0 0 8px color-mix(in srgb, var(--color-primary) 20%, transparent);
	}

	/* Sublinks sit above the stretched link */
	.card-title {
		font-size: var(--text-h3);
	}

	.sublink {
		display: inline-flex;
		align-items: center;
		gap: 0.25rem;
		position: relative;
		z-index: 1;
		border-radius: var(--radius-sm);
		padding: 0.25rem 0.5rem;
		text-decoration: none;
		color: var(--color-accent);
		transition: color 150ms, background-color 150ms;
	}

	.sublink-icon {
		font-size: 0.875em;
	}

	.sublink:hover {
		text-decoration: underline;
		background-color: color-mix(in srgb, var(--color-accent-container) 40%, transparent);
	}

	:global(.dark) .sublink:hover {
		background-color: color-mix(in srgb, var(--color-accent) 15%, transparent);
	}

	.sublink:focus-visible {
		outline: 2px solid var(--color-accent);
		outline-offset: 2px;
	}

	.sublink:active {
		background-color: color-mix(in srgb, var(--color-accent-container) 60%, transparent);
	}

	:global(.dark) .sublink:active {
		background-color: color-mix(in srgb, var(--color-accent) 25%, transparent);
	}

	@media (prefers-reduced-motion: reduce) {
		.card-wrapper {
			transition: none;
		}

		.card-wrapper:hover {
			transform: none;
		}

		.sublink {
			transition: none;
		}
	}

	@media (pointer: coarse), (max-width: 640px) {
		.sublink {
			min-height: 2.75rem;
			font-size: var(--text-sm);
		}
	}
</style>
