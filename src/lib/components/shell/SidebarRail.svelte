<script lang="ts">
import { MediaQuery } from 'svelte/reactivity';
import * as m from '#lib/paraglide/messages.js';
import { accountShellOf } from '#lib/state/account-shell.svelte.ts';
import { getSidebar } from '#lib/state/sidebar.svelte.ts';
import { useSurface } from '#lib/styles/elevation.ts';
import { cn } from '#lib/utils/cn.ts';
import { page } from '$app/state';
import DiceRollButton from './DiceRollButton.svelte';
import SidebarAction from './SidebarAction.svelte';
import SidebarLogo from './SidebarLogo.svelte';
import SidebarNav from './SidebarNav.svelte';
import SidebarTriggers from './SidebarTriggers.svelte';
import ThemeToggle from './ThemeToggle.svelte';
import UserMenu from './UserMenu.svelte';

interface Props {
	isAdmin?: boolean;
	class?: string;
}

let { isAdmin = false, class: className }: Props = $props();

// The rail is the sidebar plane (level 1). It keeps its own bg-surface-1 / edge-glow look,
// but seeds the elevation context so surfaces opened from it climb relatively — UserMenu's
// menu resolves to E2 and its submenu to E3 (no hardcoded rungs, never skips a level).
useSurface();

const sidebar = getSidebar();
// The account shell, not the session-state context: that context's user is captured at mount.
const user = $derived(accountShellOf(page.data).session?.user ?? null);

const hasHover = new MediaQuery('(hover: hover)');
const isDesktop = new MediaQuery('(min-width: 1024px)');

function handleMouseEnter() {
	// Only hover-expand on desktop devices with hover capability
	if (hasHover.current && isDesktop.current && !sidebar.pinned) {
		sidebar.expand();
	}
}

function handleMouseLeave() {
	sidebar.collapse();
}

function handleClick() {
	// Click-to-toggle on tablet or touch devices
	if (!hasHover.current || !isDesktop.current) {
		if (sidebar.expanded) {
			sidebar.collapse();
		} else {
			sidebar.expand();
		}
	}
}

function handlePin(event: MouseEvent) {
	event.stopPropagation();
	sidebar.togglePin();
}
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions, a11y_no_static_element_interactions -->
<aside
	class={cn('fixed top-0 left-0 bg-surface-1 border-r border-border z-sidebar flex flex-col overflow-hidden transition-all duration-normal motion-reduce:transition-none', className)}
	style:width={sidebar.expanded ? 'var(--sidebar-expanded-width)' : 'var(--sidebar-rail-width)'}
	style:height="100dvh"
	onmouseenter={handleMouseEnter}
	onmouseleave={handleMouseLeave}
	onclick={handleClick}
	role="presentation"
>
	<div class="p-2 border-b border-border">
		<SidebarLogo />
	</div>

	<SidebarTriggers />

	<SidebarNav {isAdmin} />

	<div class="p-2 border-t border-border">
		{#if !user}
			<ThemeToggle class="!px-0" />
		{/if}
		<DiceRollButton class="!px-0" />
		<UserMenu
			user={user ? { id: user.id, name: user.name ?? '', email: user.email } : null}
			variant="rail"
			forceExpanded={sidebar.expanded}
		/>
		<div class="pin">
			<SidebarAction
				expanded={sidebar.expanded}
				label={sidebar.pinned ? m.shell_close_menu() : m.shell_keep_menu_open()}
				icon={sidebar.pinned ? 'i-lucide-chevrons-left' : 'i-lucide-chevrons-right'}
				onclick={handlePin}
			/>
		</div>
	</div>
</aside>

<!-- Noise glow: lives outside aside so it isn't clipped by overflow-hidden -->
<div
	class="grain-glow grain-glow-right"
	class:active={sidebar.expanded}
	aria-hidden="true"
></div>

<style>
	/* Scale sidebar icons with the width setting */
	aside :global(.text-icon-md) {
		font-size: var(--sidebar-icon-size);
	}

	/* Rail items: always square, size driven by sidebar width setting */
	aside :global(.rail-item) {
		width: var(--sidebar-item-size);
		height: var(--sidebar-item-size);
	}

	.pin {
		display: none;
	}

	@media (min-width: 1024px) {
		.pin {
			display: block;
		}

		:global(:root[data-sidebar-restore]) aside {
			width: var(--sidebar-expanded-width) !important;
		}
	}

	:global(:root[data-sidebar-restore]) aside,
	:global(:root[data-sidebar-restore]) aside :global(*),
	:global(:root[data-sidebar-restore]) .grain-glow-right {
		transition: none !important;
	}

	.grain-glow-right {
		left: var(--sidebar-rail-width);
		--grain-glow-offset: calc(var(--sidebar-expanded-width) - var(--sidebar-rail-width));
	}
</style>
