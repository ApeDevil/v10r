<script lang="ts">
import * as m from '#lib/paraglide/messages.js';
/**
 * Navigation container for sidebar.
 * Rail mode: Icons only
 * Expanded mode: Icons + labels
 */

import { deLocalizeHref } from '#lib/i18n/index.ts';
import { activeNavHref, adminNavItem, navItems } from '#lib/nav/index.ts';
import { getSidebar } from '#lib/state/sidebar.svelte.ts';
import { cn } from '#lib/utils/cn.ts';
import { page } from '$app/state';
import NavItem from './NavItem.svelte';

interface Props {
	forceExpanded?: boolean; // Force expanded mode (for drawer)
	useFlyout?: boolean;
	isAdmin?: boolean;
	class?: string;
}

let { forceExpanded = false, useFlyout = true, isAdmin = false, class: className }: Props = $props();

const sidebar = getSidebar();

const isExpanded = $derived(forceExpanded || sidebar.expanded);
const effectiveItems = $derived(isAdmin ? [...navItems, adminNavItem] : navItems);
const activeHref = $derived(activeNavHref(deLocalizeHref(page.url.pathname), effectiveItems));
</script>

<nav class={cn('flex-1 overflow-y-auto p-2 scrollbar-nav', className)} aria-label={m.shell_main_navigation()}>
	<ul class="list-none m-0 p-0 flex flex-col gap-1">
		{#each effectiveItems as item (item.href)}
			<li>
				<NavItem
					href={item.href}
					icon={item.icon}
					label={item.label}
					active={item.href === activeHref}
					children={item.children}
					menu={item.menu}
					forceExpanded={isExpanded}
					{useFlyout}
				/>
			</li>
		{/each}
	</ul>
</nav>

<style>
	/* Custom scrollbar styling - UnoCSS doesn't provide these pseudo-elements */
	.scrollbar-nav::-webkit-scrollbar {
		width: 6px;
	}

	.scrollbar-nav::-webkit-scrollbar-track {
		background: transparent;
	}

	.scrollbar-nav::-webkit-scrollbar-thumb {
		background: var(--color-border);
		border-radius: 3px;
	}

	.scrollbar-nav::-webkit-scrollbar-thumb:hover {
		background: var(--color-muted);
	}
</style>
