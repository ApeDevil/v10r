<script lang="ts">
/**
 * Navigation item with two modes:
 * - Flyout (default): Hover opens a portal flyout for children
 * - Dropdown (mobile): Click chevron opens inline dropdown
 */

import { untrack } from 'svelte';
import { IconButton } from '#lib/components/primitives/icon-button/index.ts';
import { Tooltip } from '#lib/components/primitives/tooltip/index.ts';
import { deLocalizeHref, localizeHref } from '#lib/i18n/index.ts';
import type { LabelFn, NavChild } from '#lib/nav/index.ts';
import { cn } from '#lib/utils/cn.ts';
import { page } from '$app/state';
import NavAccordion from './NavAccordion.svelte';
import NavFlyout from './NavFlyout.svelte';
import NavLink from './NavLink.svelte';

interface Props {
	href: string;
	/** CSS icon class (e.g., 'i-lucide-home') */
	icon: string;
	label: LabelFn;
	children?: NavChild[];
	menu?: NavChild[];
	forceExpanded?: boolean;
	useFlyout?: boolean;
	class?: string;
}

let {
	href,
	icon,
	label,
	children = [],
	menu = children,
	forceExpanded = false,
	useFlyout = true,
	class: className,
}: Props = $props();

let isDropdownOpen = $state(false);

const isActive = $derived.by(() => {
	const path = deLocalizeHref(page.url.pathname);
	const covers = (root: string) => path === root || (root !== '/' && path.startsWith(`${root}/`));
	return covers(href) || children.some((child) => covers(child.href));
});

function toggleDropdown(e: MouseEvent) {
	e.preventDefault();
	e.stopPropagation();
	isDropdownOpen = !isDropdownOpen;
}

function closeDropdown() {
	isDropdownOpen = false;
}

$effect(() => {
	page.url.pathname; // tracked: re-runs on every route change
	untrack(() => {
		isDropdownOpen = false;
	}); // untracked: mutation only, no dependency
});

const hasFlyoutChildren = $derived(menu.length > 0 && useFlyout);
const hasDropdownChildren = $derived(menu.length > 0 && !useFlyout);
</script>

{#snippet navLink()}
	<NavLink
		href={localizeHref(href)}
		active={isActive}
		style="min-height: var(--sidebar-item-size)"
		class={cn(
			'flex items-center no-underline text-muted rounded-md transition-all duration-fast whitespace-nowrap relative hover:bg-fg-alpha hover:text-fg focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2 motion-reduce:transition-none',
			forceExpanded
				? 'gap-3 px-2 flex-1'
				: 'justify-center rail-item'
		)}
		aria-label={forceExpanded ? undefined : label()}
	>
		<span class={cn(icon, 'text-icon-md shrink-0 leading-none')} ></span>
		{#if forceExpanded}
			<span class="nav-label text-sm font-medium flex-1 opacity-0 motion-reduce:opacity-100">{label()}</span>
		{/if}
	</NavLink>
{/snippet}

<div class={cn('relative', className)}>
	{#if hasFlyoutChildren}
		<NavFlyout items={menu} {label} {forceExpanded}>
			<div class="flex items-center gap-0 relative">
				{@render navLink()}
			</div>
		</NavFlyout>
	{:else}
		<!-- No flyout: tooltip for rail, plain link for expanded -->
		<div class="flex items-center gap-0 relative">
			{#if forceExpanded}
				{@render navLink()}
			{:else}
				<Tooltip content={label()} side="right" delayDuration={300}>
					{@render navLink()}
				</Tooltip>
			{/if}

			{#if hasDropdownChildren && forceExpanded}
				<IconButton
					size="md"
					variant="subtle"
					icon="i-lucide-chevron-right"
					class={cn(
						'absolute right-0 text-icon-sm transition-all duration-fast motion-reduce:transition-none',
						isDropdownOpen && 'rotate-90 motion-reduce:rotate-0',
						isActive && 'nav-active-chevron'
					)}
					onclick={toggleDropdown}
					label={isDropdownOpen ? 'Close submenu' : 'Open submenu'}
					expanded={isDropdownOpen}
				/>
			{/if}
		</div>

		{#if hasDropdownChildren && forceExpanded}
			<NavAccordion items={menu} open={isDropdownOpen} onClose={closeDropdown} />
		{/if}
	{/if}
</div>

<style>
	@keyframes fadeIn {
		to {
			opacity: 1;
		}
	}

	.nav-label {
		animation: fadeIn var(--duration-fast) forwards;
	}

	@media (prefers-reduced-motion: reduce) {
		.nav-label {
			animation: none;
			opacity: 1;
		}
	}

	:global(.icon-button.nav-active-chevron) {
		color: var(--color-on-primary);
	}

	:global(.icon-button.nav-active-chevron:hover) {
		background-color: color-mix(in srgb, var(--color-on-primary) 20%, transparent);
	}
</style>
