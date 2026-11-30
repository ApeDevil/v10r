<script lang="ts">
/**
 * One sidebar action button, the shell's dual-mode control: a round icon in the rail, a labelled
 * row when the sidebar is expanded (or forced expanded in the mobile drawer). The `field` look is
 * the expanded "fake input" of the search and assistant triggers.
 *
 * The one place the sidebar's action button is defined (component-first exception
 * `specialized`): Search, Vely, Theme and Shuffle all render through it, so the rail keeps one
 * look and one focus, disabled and tooltip contract. Icons stay mounted across expand/collapse to
 * prevent DOM swap jank.
 */
import type { Snippet } from 'svelte';
import { cn } from '#lib/utils/cn.ts';

interface Props {
	/** Rail or row. */
	expanded: boolean;
	/** Accessible name; shown as the row's text unless `text` is given. */
	label: string;
	/** Visible row text when it differs from the accessible name. */
	text?: string;
	/** UnoCSS icon class, or `iconSnippet` for a decorated icon. */
	icon?: string;
	iconSnippet?: Snippet;
	/** Trailing row content (a shortcut, a chevron). */
	trailing?: Snippet;
	/** Rail tooltip text; defaults to `label`. */
	tooltip?: string;
	/** `row`: a plain list row. `field`: the bordered fake-input row of the triggers. */
	look?: 'row' | 'field';
	disabled?: boolean;
	onclick: (e: MouseEvent) => void;
	class?: string;
}

let {
	expanded,
	label,
	text,
	icon,
	iconSnippet,
	trailing,
	tooltip,
	look = 'row',
	disabled = false,
	onclick,
	class: className,
}: Props = $props();
</script>

<button
	type="button"
	style:height="var(--sidebar-item-size)"
	class={cn(
		'flex items-center whitespace-nowrap text-muted cursor-pointer border overflow-hidden transition-colors duration-fast motion-reduce:transition-none disabled:opacity-40 disabled:cursor-not-allowed',
		'focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2',
		expanded
			? cn(
					'gap-2 px-2 rounded-md text-sm text-left w-full hover:bg-fg-alpha',
					look === 'field' ? 'bg-bg border-border hover:border-primary' : 'bg-transparent border-transparent hover:text-fg',
				)
			: 'justify-center border-transparent bg-transparent rounded-full opacity-60 hover:opacity-100 hover:bg-fg-alpha hover:text-fg rail-item',
		className,
	)}
	{onclick}
	{disabled}
	aria-label={expanded && !text ? undefined : label}
	title={expanded ? undefined : (tooltip ?? label)}
>
	{#if iconSnippet}
		{@render iconSnippet()}
	{:else if icon}
		<span class={cn(icon, 'text-icon-md shrink-0')} aria-hidden="true"></span>
	{/if}
	{#if expanded}
		<span class="sidebar-action-text flex-1 opacity-0 motion-reduce:opacity-100">{text ?? label}</span>
		{#if trailing}
			<span class="sidebar-action-text opacity-0 motion-reduce:opacity-100">{@render trailing()}</span>
		{/if}
	{/if}
</button>

<style>
	@keyframes fadeIn {
		to {
			opacity: 1;
		}
	}

	.sidebar-action-text {
		animation: fadeIn var(--duration-fast) forwards;
	}

	@media (prefers-reduced-motion: reduce) {
		.sidebar-action-text {
			animation: none;
			opacity: 1;
		}
	}
</style>
