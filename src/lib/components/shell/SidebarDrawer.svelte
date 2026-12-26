<script lang="ts">
import { IconButton } from '#lib/components/primitives/index.ts';
import { locales, localizeHref } from '#lib/i18n/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { accountShellOf } from '#lib/state/account-shell.svelte.ts';
import { layerStack, setLayerScope } from '#lib/state/layer-stack.svelte.ts';
import { getSidebar } from '#lib/state/sidebar.svelte.ts';
import { useSurface } from '#lib/styles/elevation.ts';
import { cn } from '#lib/utils/cn.ts';
import { trapFocus } from '#lib/utils/focus-trap.ts';
import { afterNavigate } from '$app/navigation';
import { page } from '$app/state';
import DiceRollButton from './DiceRollButton.svelte';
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

// The mobile drawer is the sidebar plane on its own scrim (level 1, like the rail). Seeds the
// elevation context so its UserMenu climbs relatively (menu E2 → panel E3).
const s = useSurface();

// Own everything opened from inside the drawer (its UserMenu, that menu's sign-out
// confirm) so the yield effect below can tell those apart from a competing surface.
setLayerScope('sidebar-drawer');

const sidebar = getSidebar();
const user = $derived(accountShellOf(page.data).session?.user ?? null);

const currentLocale = $derived(page.data.locale ?? 'en');
const currentHref = $derived(page.url.pathname + page.url.search + page.url.hash);
const LANGUAGE_LABELS: Record<string, () => string> = {
	en: m.shell_language_en,
	de: m.shell_language_de,
	ru: m.shell_language_ru,
};

let drawerRef: HTMLElement | undefined = $state();
let overlayRef: HTMLElement | undefined = $state();

$effect(() => {
	if (sidebar.mobileOpen && drawerRef) {
		const cleanup = trapFocus(drawerRef);
		return cleanup;
	}
});

// Register as a dismissal layer while open, so Escape/overlay peel one layer at a
// time when a menu (its own layer) is stacked on top of the drawer.
$effect(() => {
	if (sidebar.mobileOpen) {
		layerStack.push('sidebar-drawer');
		return () => layerStack.pop('sidebar-drawer');
	}
});

// Close on navigation: a surviving drawer keeps its focus trap over the
// destination page.
afterNavigate(({ shallow }) => {
	// A shallow navigation stays on the page the drawer belongs to.
	if (!shallow && sidebar.mobileOpen) sidebar.closeMobile();
});

// Yield to a FOREIGN layer that opens above us (desk drawers/sheets, the command
// palette, the Vely sheet — all register on the same layerStack) — one scrim at a
// time, with zero import edges between shell and dock. `ownsTop`, not `top !==
// 'sidebar-drawer'`: our own UserMenu is a layer too, and a blanket check closed
// the drawer — unmounting the menu with it — the instant it was tapped. No
// self-loop: closing pops our own id, the stack empties, ownsTop goes true.
$effect(() => {
	if (sidebar.mobileOpen && !layerStack.ownsTop('sidebar-drawer')) {
		yielded = true;
		sidebar.closeMobile();
	}
});

// Focus hand-off: the control that opened the foreign layer (Search, Vely)
// lived in this drawer and left with it, so that layer's own focus return lands on nothing.
// When the last layer closes, focus comes home to the menu button the drawer belongs to,
// unless the closing layer already put it somewhere real.
let yielded = false;
$effect(() => {
	const depth = layerStack.depth; // read first: the effect must track the stack while idle
	if (!yielded || depth > 0) return;
	yielded = false;
	requestAnimationFrame(() => {
		const active = document.activeElement;
		if (active && active !== document.body && (active as HTMLElement).offsetParent !== null) return;
		document.querySelector<HTMLElement>('button.sidebar-fab')?.focus();
	});
});

// Close on Escape key — only when no layer (menu, modal) was stacked above us when
// the keypress began (wasTop, not isTop: a covering Bits menu closes itself
// synchronously before this window handler runs).
function handleKeydown(e: KeyboardEvent) {
	if (e.key === 'Escape' && sidebar.mobileOpen && layerStack.wasTop('sidebar-drawer')) {
		sidebar.closeMobile();
	}
}

// Close on overlay click — same top-layer guard as Escape (the menu already
// dismissed itself on this click's preceding pointerdown).
function handleOverlayClick() {
	if (layerStack.wasTop('sidebar-drawer')) {
		sidebar.closeMobile();
	}
}
</script>

<svelte:window onkeydown={handleKeydown} />

{#if sidebar.mobileOpen}
	<div
		bind:this={overlayRef}
		class="drawer-overlay fixed inset-0 bg-scrim z-overlay motion-reduce:animate-none"
		onclick={handleOverlayClick}
		role="presentation"
	></div>

	<!-- Drawer — scrimmed + focus-trapped ⇒ APG modal dialog semantics; the
		navigation landmark lives on the SidebarNav inside. -->
	<aside
		bind:this={drawerRef}
		{...s.attrs}
		class={cn('sidebar-drawer fixed top-0 right-0 border-l z-drawer flex flex-col motion-reduce:animate-none', className)}
		style:width="var(--sidebar-mobile-width)"
		style:height="100dvh"
		role="dialog"
		aria-modal="true"
		aria-label={m.shell_main_navigation()}
	>
		<div class="flex items-center justify-between gap-3 p-4 border-b border-border">
			<SidebarLogo forceExpanded />
			<IconButton icon="i-lucide-x" label={m.shell_close_menu()} size="md" class="min-w-[44px] min-h-[44px] text-2xl" onclick={() => sidebar.closeMobile()} />
		</div>

		<SidebarTriggers forceExpanded />

		<SidebarNav forceExpanded useFlyout={false} {isAdmin} />

		<div class="p-2 border-t border-border">
			{#if !user}
				<ThemeToggle forceExpanded />
				<nav class="drawer-languages" aria-label={m.shell_language_choose()}>
					<span class="i-lucide-globe language-icon" aria-hidden="true"></span>
					{#each locales as locale (locale)}
						<a
							href={localizeHref(currentHref, { locale })}
							lang={locale}
							hreflang={locale}
							aria-current={locale === currentLocale ? 'true' : undefined}
							data-sveltekit-reload
						>
							{LANGUAGE_LABELS[locale]?.() ?? locale}
						</a>
					{/each}
				</nav>
			{/if}
			<DiceRollButton forceExpanded />
			<UserMenu user={user ? { id: user.id, name: user.name ?? '', email: user.email } : null} variant="drawer" forceExpanded />
		</div>
	</aside>
{/if}

<!-- Noise glow: dark-mode-only edge contrast against the darkened content behind the drawer -->
<div
	class="grain-glow grain-glow-left"
	class:active={sidebar.mobileOpen}
	aria-hidden="true"
></div>

<style>
	@keyframes fadeIn {
		from {
			opacity: 0;
		}
		to {
			opacity: 1;
		}
	}

	@keyframes slideIn {
		from {
			transform: translateX(100%);
		}
		to {
			transform: translateX(0);
		}
	}

	.drawer-overlay {
		animation: fadeIn var(--duration-fast);
	}

	.sidebar-drawer {
		padding-bottom: var(--consent-banner-height, 0px);
		animation: slideIn var(--duration-normal) var(--ease-default);
	}

	@media (prefers-reduced-motion: reduce) {
		.drawer-overlay,
		.sidebar-drawer {
			animation: none;
		}
	}

	/* Mobile drawer noise glow — dark mode only; lifted above the overlay for edge contrast.
	   Mobile-only scoping is automatic (parent .sidebar-mobile is display:none ≥768px). */
	.grain-glow-left {
		right: var(--sidebar-mobile-width); /* right edge meets the drawer's left edge */
		z-index: calc(var(--z-drawer) - 1); /* above overlay (30), below drawer (40) */
		--grain-glow-size: 110px; /* medium */
		--grain-glow-opacity: 0.15; /* medium — local override, desktop rail unaffected */
		display: none; /* hidden in light mode */
	}

	:global(.dark) .grain-glow-left {
		display: block; /* dark mode only */
	}

	.drawer-languages {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--spacing-1);
		min-height: 2.75rem;
		padding-inline: var(--spacing-3);
	}
	.language-icon {
		margin-inline-end: var(--spacing-2);
		font-size: 1.125rem;
		color: var(--color-muted);
	}
	.drawer-languages a {
		display: inline-flex;
		align-items: center;
		min-height: 2.75rem;
		padding-inline: var(--spacing-2);
		border-radius: var(--radius-control);
		color: var(--color-fg);
		font-size: var(--text-sm);
		text-decoration: none;
	}
	.drawer-languages a[aria-current='true'] {
		font-weight: 600;
		text-decoration: underline;
		text-underline-offset: 0.2em;
	}
	.sidebar-drawer {
		--sidebar-item-size: 2.75rem;
	}
	.sidebar-drawer :global(.nav-accordion a) {
		display: flex;
		align-items: center;
		min-height: 2.75rem;
	}
</style>
