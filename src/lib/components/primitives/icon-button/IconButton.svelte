<!--
@component
IconButton — an action shown only as an icon.

- `label` is required: it is the accessible name, and the tooltip text when `tooltip` is set.
  A visible tooltip never replaces it (it does not reach assistive technology on its own).
- `pressed` makes it a toggle (`aria-pressed`); `expanded` marks a disclosure (`aria-expanded`).
- `loading` keeps the size, shows a spinner, sets `aria-busy` and blocks activation.
- `href` renders a link with the same look (navigation, never an action).
- Native button behaviour is kept: `type` (defaults to `button`, so it never submits a form by
  accident), `form`, `name`, `value`, `disabled` and every event pass through.
-->
<script lang="ts">
import { Tooltip as TooltipPrimitive } from 'bits-ui';
import type { Snippet } from 'svelte';
import type { HTMLAnchorAttributes, HTMLButtonAttributes } from 'svelte/elements';
import { cn } from '#lib/utils/cn.ts';
import { type IconButtonVariants, iconButtonVariants } from './icon-button';

type Props = IconButtonVariants & {
	/** UnoCSS icon class, e.g. `i-lucide-x`. Ignored when `children` is given. */
	icon?: string;
	/** The accessible name (and tooltip text). */
	label: string;
	/** Show `label` as a tooltip on hover and focus. */
	tooltip?: boolean;
	tooltipSide?: 'top' | 'right' | 'bottom' | 'left';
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
	tooltip = false,
	tooltipSide = 'top',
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

{#snippet control(triggerProps: Record<string, unknown>)}
	{#if href}
		<a bind:this={ref} {href} class={classes} aria-label={label} {...rest} {...triggerProps}>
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
			{...triggerProps}
		>
			{@render glyph()}
		</button>
	{/if}
{/snippet}

{#if tooltip}
	<TooltipPrimitive.Root delayDuration={300}>
		<TooltipPrimitive.Trigger>
			{#snippet child({ props })}
				{@render control(props)}
			{/snippet}
		</TooltipPrimitive.Trigger>
		<TooltipPrimitive.Portal>
			<TooltipPrimitive.Content
				side={tooltipSide}
				sideOffset={4}
				collisionPadding={8}
				class="z-tooltip rounded-md bg-surface-3 px-2 py-1 text-fluid-xs text-fg shadow-md"
			>
				{label}
			</TooltipPrimitive.Content>
		</TooltipPrimitive.Portal>
	</TooltipPrimitive.Root>
{:else}
	{@render control({})}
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
