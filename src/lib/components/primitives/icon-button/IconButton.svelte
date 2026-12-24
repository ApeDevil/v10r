<!--
@component
IconButton — an action shown only as an icon.

- `label` is required: it is the accessible name. For a hint on hover pass `title`; it never
  replaces the name.
- `pressed` makes it a toggle (`aria-pressed`); `expanded` marks a disclosure (`aria-expanded`).
- `loading` keeps the size, shows a spinner, sets `aria-busy` and blocks activation.
- `href` renders a link with the same look (navigation, never an action).
- Native button behaviour is kept: `type` (defaults to `button`, so it never submits a form by
  accident), `form`, `name`, `value`, `disabled` and every event pass through.
-->
<script lang="ts">
import type { Snippet } from 'svelte';
import type { HTMLAnchorAttributes, HTMLButtonAttributes } from 'svelte/elements';
import { cn } from '#lib/utils/cn.ts';
import { type IconButtonVariants, iconButtonVariants } from './icon-button';

type Props = IconButtonVariants & {
	/** UnoCSS icon class, e.g. `i-lucide-x`. Ignored when `children` is given. */
	icon?: string;
	/** The accessible name. */
	label: string;
	pressed?: boolean;
	expanded?: boolean;
	loading?: boolean;
	href?: string;
	class?: string;
	/** Custom glyph (an avatar, a composed icon); decorative, the name stays `label`. */
	children?: Snippet;
	/** The underlying element, for focus management by the owner. */
	ref?: HTMLButtonElement | HTMLAnchorElement | null;
} & Omit<HTMLButtonAttributes, 'class' | 'children' | 'aria-label' | 'aria-pressed' | 'aria-expanded'> &
	Omit<HTMLAnchorAttributes, 'class' | 'children' | 'aria-label'>;

let {
	icon,
	label,
	pressed,
	expanded,
	loading = false,
	href,
	variant,
	size,
	class: className,
	children,
	ref = $bindable(null),
	type = 'button',
	disabled,
	onclick,
	...rest
}: Props = $props();

const classes = $derived(cn(iconButtonVariants({ variant, size }), className));
</script>

{#snippet glyph()}
	{#if loading}
		<span class="i-lucide-loader-circle animate-spin" aria-hidden="true"></span>
	{:else if children}
		{@render children()}
	{:else if icon}
		<span class={icon} aria-hidden="true"></span>
	{/if}
{/snippet}

{#if href}
	<a bind:this={ref} {href} class={classes} aria-label={label} {...rest}>
		{@render glyph()}
	</a>
{:else}
	<button
		bind:this={ref}
		{type}
		class={classes}
		aria-label={label}
		aria-pressed={pressed}
		aria-expanded={expanded}
		aria-busy={loading || undefined}
		disabled={disabled || loading}
		{onclick}
		{...rest}
	>
		{@render glyph()}
	</button>
{/if}

<style>
	:global(.icon-button) {
		transition:
			background-color var(--duration-fast) var(--ease-default),
			color var(--duration-fast) var(--ease-default);
	}

	:global(.icon-button:hover:not(:disabled)) {
		background-color: color-mix(in srgb, var(--color-fg) 10%, transparent);
		color: var(--color-fg);
	}

	:global(.icon-button[aria-pressed='true']) {
		background-color: color-mix(in srgb, var(--color-primary) 15%, transparent);
		color: var(--color-primary);
	}

	:global(.icon-button-solid) {
		background-color: var(--surface-2);
		color: var(--color-fg);
		box-shadow: var(--shadow-sm);
	}

	:global(.icon-button-solid:hover:not(:disabled)) {
		background-color: var(--surface-3);
	}
</style>
