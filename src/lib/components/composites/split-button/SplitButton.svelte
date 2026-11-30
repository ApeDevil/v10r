<!--
@component
SplitButton — one primary action joined to a secondary control: a menu of alternatives
(`items`) or a single companion action (`companion`). Two separate controls in one visual
group: each has its own accessible name and its own focus stop.
-->
<script lang="ts">
import type { Snippet } from 'svelte';
import { IconButton } from '#lib/components/primitives/icon-button/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { cn } from '#lib/utils/cn.ts';
import { DropdownMenu } from '../dropdown-menu';

type MenuItem = { label: string; icon?: string; href?: string; onclick?: () => void; disabled?: boolean };

interface Props {
	/** Content of the primary action (text, optionally with an icon). */
	children: Snippet;
	onclick?: () => void;
	disabled?: boolean;
	/** Accessible name of the primary action when its content is not enough. */
	'aria-label'?: string;
	/** Alternatives shown in a menu from the secondary control. */
	items?: MenuItem[];
	/** Name of the menu trigger. */
	menuLabel?: string;
	/** A single companion action instead of a menu. */
	companion?: { icon: string; label: string; onclick: () => void };
	class?: string;
}

let {
	children,
	onclick,
	disabled = false,
	'aria-label': ariaLabel,
	items,
	menuLabel = m.primitives_split_button_more(),
	companion,
	class: className,
}: Props = $props();
</script>

<div class={cn('split-button', disabled && 'split-button-disabled', className)} role="group">
	<button type="button" class="split-button-main" {onclick} {disabled} aria-label={ariaLabel}>
		{@render children()}
	</button>
	<span class="split-button-divider" aria-hidden="true"></span>
	{#if items}
		<DropdownMenu {items} align="end">
			{#snippet trigger({ props })}
				<IconButton {...props} icon="i-lucide-chevron-down" label={menuLabel} class="split-button-aux" />
			{/snippet}
		</DropdownMenu>
	{:else if companion}
		<IconButton icon={companion.icon} label={companion.label} onclick={companion.onclick} class="split-button-aux" />
	{/if}
</div>

<style>
	.split-button {
		display: inline-flex;
		align-items: stretch;
		border-radius: var(--radius-md, 0.5rem);
		background-color: var(--color-fg);
		color: var(--color-bg);
		overflow: hidden;
	}

	.split-button-disabled {
		opacity: 0.6;
	}

	.split-button-main {
		display: inline-flex;
		align-items: center;
		gap: 0.5rem;
		padding: 0.5rem 1rem;
		background: transparent;
		color: inherit;
		border: 0;
		font: inherit;
		font-weight: 500;
		cursor: pointer;
	}

	.split-button-main:hover:not(:disabled),
	.split-button :global(.split-button-aux:hover:not(:disabled)) {
		background-color: color-mix(in srgb, var(--color-bg) 15%, transparent);
		color: inherit;
	}

	.split-button-main:focus-visible,
	.split-button :global(.split-button-aux:focus-visible) {
		outline: 2px solid var(--color-primary);
		outline-offset: -2px;
	}

	.split-button :global(.split-button-aux) {
		color: inherit;
		border-radius: 0;
		height: auto;
		width: 2.5rem;
	}

	.split-button-divider {
		width: 1px;
		background-color: color-mix(in srgb, var(--color-bg) 30%, transparent);
	}
</style>
