<script lang="ts">
import * as m from '#lib/paraglide/messages.js';
/**
 * Navigation container for sidebar.
 * Rail mode: Icons only
 * Expanded mode: Icons + labels
 */

import { adminNavItem, navItems } from '#lib/nav/index.ts';
import { getSidebar } from '#lib/state/sidebar.svelte.ts';
import { cn } from '#lib/utils/cn.ts';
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
const groups = $derived(
	effectiveItems.reduce<{ label: () => string; items: typeof effectiveItems }[]>((all, item) => {
		const last = all.at(-1);
		if (last && last.label === item.group) last.items.push(item);
		else all.push({ label: item.group, items: [item] });
		return all;
	}, []),
);
</script>

<nav class={cn('flex-1 overflow-y-auto p-2 scrollbar-nav', className)} aria-label={m.shell_main_navigation()}>
	{#each groups as group, index}
		<div class="nav-group" class:nav-group-later={index > 0}>
			{#if isExpanded}
				<p class="nav-group-label">{group.label()}</p>
			{/if}
			<ul class="list-none m-0 p-0 flex flex-col gap-1">
				{#each group.items as item}
					<li>
						<NavItem
							href={item.href}
							icon={item.icon}
							label={item.label}
							children={item.children}
							forceExpanded={isExpanded}
							{useFlyout}
						/>
					</li>
				{/each}
			</ul>
		</div>
	{/each}
</nav>

<style>
	.nav-group-later {
		margin-top: var(--spacing-2);
		padding-top: var(--spacing-2);
		border-top: 1px solid var(--color-border);
	}

	.nav-group-label {
		margin: 0 0 var(--spacing-1);
		padding-inline: var(--spacing-2);
		font-family: var(--font-mono, ui-monospace, monospace);
		font-size: var(--text-fluid-xs);
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--color-muted);
	}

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
