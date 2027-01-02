<script lang="ts">
import { onDestroy, onMount, untrack } from 'svelte';
import type { CommandPaletteItem } from '#lib/components/composites/command-palette/index.ts';
import { ToastContainer } from '#lib/components/composites/toast/index.ts';
import { DESK_PANELS } from '#lib/desk/panels.ts';
import type { Locale } from '#lib/i18n/index.ts';
import { localizeHref } from '#lib/i18n/runtime.ts';
import { navItems } from '#lib/nav/index.ts';
import * as m from '#lib/paraglide/messages.js';
import { toResult } from '#lib/search/match.ts';
import { popularPatterns } from '#lib/search/popular-patterns.ts';
import { type SearchResult, searchGroupOf } from '#lib/search/types.ts';
import type { ResolvedAnnouncement } from '#lib/server/admin/announcements.ts';
import { chatbotConversation } from '#lib/state/chatbot-conversation.svelte.ts';
import { resetDeskBotSessions } from '#lib/state/desk-bot-session-registry.ts';
import { getModals } from '#lib/state/modals.svelte.ts';
import { createSearchEngine } from '#lib/state/search.svelte.ts';
import { type Session, setSessionContext } from '#lib/state/session.svelte.ts';
import { getSidebar } from '#lib/state/sidebar.svelte.ts';
import { getTheme } from '#lib/state/theme.svelte.ts';
import { getToast } from '#lib/state/toast.svelte.ts';
import { cn } from '#lib/utils/cn.ts';
import { whenIdle } from '#lib/utils/when-idle.ts';
import { goto } from '$app/navigation';
import { page } from '$app/state';
import AnnouncementBanner from './AnnouncementBanner.svelte';
import ConsentBanner from './ConsentBanner.svelte';
import Footer from './Footer.svelte';
import NavigationProgress from './NavigationProgress.svelte';
import { offerReload } from './offer-reload.ts';
import Sidebar from './Sidebar.svelte';
import SessionMonitor from './session/SessionMonitor.svelte';

type Props = {
	children?: import('svelte').Snippet;
	session?: Session;
	isAdmin?: boolean;
	/** Immersive mode: hides the footer for full-viewport layouts like the desk. */
	immersive?: boolean;
	announcements?: ResolvedAnnouncement[];
};

let { children, session = null, isAdmin = false, immersive = false, announcements = [] }: Props = $props();

// svelte-ignore state_referenced_locally
const sessionContext = setSessionContext(session);
// The context owns a 1 s expiry timer. The public, account, admin and desk layouts
// each mount their own shell, so a timer left running here leaked one interval per
// layout-group switch for the life of the tab.
onDestroy(() => sessionContext.destroy());
// On a page served as a file the account arrives after mount (#lib/state/account-shell.svelte.ts).
// svelte-ignore state_referenced_locally
let contextExpiresAt = session?.expiresAt?.toString() ?? null;
$effect(() => {
	const expiresAt = session?.expiresAt?.toString() ?? null;
	if (expiresAt === contextExpiresAt) return;
	contextExpiresAt = expiresAt;
	sessionContext.updateSession(session);
});

const modals = getModals();
const sidebar = getSidebar();
const theme = getTheme();
const toast = getToast();

// Dynamic Chatbot — loads the chatbot view graph only once the assistant is non-closed.
// The heavy ai / @ai-sdk/svelte graph itself is pulled lazily inside the chatbot-session
// singleton's ensureChat() (first open), keeping it out of the initial page payload.
let ChatbotComponent: typeof import('#lib/components/composites/chatbot/index.ts').Chatbot | null = $state(null);

$effect(() => {
	if (chatbotConversation.phase !== 'closed' && !ChatbotComponent) {
		import('#lib/components/composites/chatbot/index.ts').then(
			(mod) => {
				ChatbotComponent = mod.Chatbot;
			},
			() => {
				if (chatbotConversation.phase !== 'open') return;
				chatbotConversation.minimize();
				offerReload(toast, m.shell_ai_assistant());
			},
		);
	}
});

// The chatbot is docked as a right-hand column on desktop while open; reflow main so
// the panel never overlaps content. Mobile uses a bottom sheet (no horizontal reflow).
// A page that embeds the thread (the chatbot showcase) takes the dock's place.
const chatDocked = $derived(chatbotConversation.phase === 'open' && !chatbotConversation.embedded);

// Hand the singleton the live user id (resume pointer + cross-user guard + sign-in
// gate). Reactive, not onMount-only: client-side logout (signOutAndFlush →
// refreshAll → goto) updates the session prop WITHOUT remounting this shell, and the gate
// must flip to 'auth_required' and the previous account's live threads end right then.
// On a page served as a file the user arrives after mount, so the thread this tab had before
// a full page load comes back here (signed-in only: an anonymous visitor must not adopt it).
$effect(() => {
	const userId = session?.user?.id;
	if (chatbotConversation.setUser(userId)) resetDeskBotSessions();
	if (userId) untrack(() => chatbotConversation.hydratePointer());
});

// Honor a one-shot reopen intent from the sign-in round-trip: reopen Velo even if
// auth was abandoned — the panel just shows the gate again, which is honest continuity.
onMount(() => {
	if (chatbotConversation.consumeReopenIntent()) void chatbotConversation.open();
});

// The command palette is closed on almost every page view, and it carries bits-ui's
// command + dialog machinery (~10 KB gz) that nothing else in the shell needs. It is
// imported on first open, and warmed once the browser is idle so ⌘K does not wait on
// the network: the bytes still arrive, but after hydration rather than competing with it.
let CommandPalette: typeof import('#lib/components/composites/command-palette/CommandPalette.svelte').default | null =
	$state(null);
function loadCommandPalette(): void {
	if (CommandPalette) return;
	import('#lib/components/composites/command-palette/CommandPalette.svelte').then(
		(mod) => {
			CommandPalette = mod.default;
		},
		() => {
			if (!modals.quickSearchOpen) return;
			modals.close();
			offerReload(toast, m.shell_search());
		},
	);
}
let ShortcutsDialog: typeof import('./ShortcutsDialog.svelte').default | null = $state(null);
function loadShortcutsDialog(): void {
	if (ShortcutsDialog) return;
	import('./ShortcutsDialog.svelte').then(
		(mod) => {
			ShortcutsDialog = mod.default;
		},
		() => {
			if (!modals.isOpen('shortcuts')) return;
			modals.close();
			offerReload(toast, m.shell_keyboard_shortcuts());
		},
	);
}

function warmClosedDialogs(): void {
	loadCommandPalette();
	loadShortcutsDialog();
}

$effect(() => {
	if (modals.quickSearchOpen) loadCommandPalette();
	if (modals.isOpen('shortcuts')) loadShortcutsDialog();
});
onMount(() => whenIdle(warmClosedDialogs, 4000));

// Universal search engine: instant client lane (prerendered shard) + debounced
// server lane (full-body docs + live blog). Lazy-fetches the shard on first open.
const search = createSearchEngine();
let searchQuery = $state('');
const activeLocale = $derived((page.params.locale ?? 'en') as Locale);

$effect(() => {
	search.setLocale(activeLocale);
});
$effect(() => {
	search.setQuery(searchQuery);
});
$effect(() => {
	if (modals.quickSearchOpen) search.ensureLoaded();
});

const SURFACE_ICON: Record<string, string> = {
	page: 'i-lucide-file-text',
	showcase: 'i-lucide-view',
	section: 'i-lucide-component',
	doc: 'i-lucide-book-open',
	blog: 'i-lucide-newspaper',
};

function toItem(r: SearchResult): CommandPaletteItem {
	return {
		id: r.id,
		type: searchGroupOf(r),
		label: r.title,
		icon: r.icon ?? SURFACE_ICON[r.surface] ?? 'i-lucide-file',
		href: localizeHref(r.path) + (r.anchor ?? ''),
		hint: r.breadcrumb.length > 0 ? r.breadcrumb.join(' / ') : undefined,
		snippet: r.snippet ?? undefined,
		highlight: r.highlight,
		badge: r.badge,
	};
}

// Merge both lanes, de-duping by destination (server result wins → richer snippet).
const searchResultItems = $derived.by<CommandPaletteItem[]>(() => {
	const byDest = new Map<string, SearchResult>();
	const key = (r: SearchResult) => `${r.surface}:${r.path}:${r.anchor ?? ''}`;
	for (const r of search.instant) byDest.set(key(r), r);
	for (const r of search.async) byDest.set(key(r), r);
	return Array.from(byDest.values()).map(toItem);
});

const suggestedItems = $derived<CommandPaletteItem[]>([
	...navItems.map((item) => ({
		id: `page-${item.href}`,
		type: 'page' as const,
		label: item.label(),
		icon: item.icon,
		href: localizeHref(item.href),
	})),
	...popularPatterns(search.records).map((record) => toItem(toResult(record, 0))),
]);

const panelSearchItems = $derived(
	Object.values(DESK_PANELS).map((p) => ({
		id: `desk-${p.type}`,
		type: 'panel' as const,
		label: p.label,
		icon: p.icon ?? 'i-lucide-layout-grid',
		action: () => goto(localizeHref(`/showcases/desk?open=${p.type}`)),
		hint: page.url.pathname !== '/showcases/desk' ? m.shell_opens_in_desk() : undefined,
		secondary: {
			icon: 'i-lucide-external-link',
			label: m.shell_open_panel_in_new_tab({ panel: p.label }),
			action: () => window.open(localizeHref(`/showcases/desk?open=${p.type}`), '_blank'),
		},
	})),
);

const searchItems = $derived<CommandPaletteItem[]>([
	...(searchQuery.trim() ? [...searchResultItems, ...panelSearchItems] : suggestedItems),
	{
		id: 'toggle-theme',
		type: 'action' as const,
		label: m.shell_toggle_theme(),
		icon: 'i-lucide-sun-moon',
		action: () => theme.setMode(theme.isDark ? 'light' : 'dark'),
	},
	{
		id: 'shortcuts',
		type: 'action' as const,
		label: m.shell_keyboard_shortcuts(),
		icon: 'i-lucide-keyboard',
		action: () => modals.open('shortcuts'),
	},
	{
		id: 'ai-assistant',
		type: 'action' as const,
		label: m.shell_ai_assistant(),
		icon: 'i-lucide-bot',
		action: () => chatbotConversation.open(),
	},
]);
</script>

<NavigationProgress />

<a href="#main-content" class="absolute -top-full left-0 py-2 px-4 bg-primary text-on-primary z-modal no-underline focus:top-0">{m.shell_skip_to_main()}</a>

<!-- 100svh, not 100vh/min-h-screen: vh is the LARGE viewport, so with mobile
	browser chrome expanded the bottom of a 100vh box sits below the fold. -->
<div class="flex min-h-[100svh]">
	<Sidebar {isAdmin} />

	<!-- inert while the mobile drawer is open: a screen reader's virtual cursor could
	     otherwise read and activate content behind the scrim (Footer is inside main).
	     Banners/toasts/palette are siblings above the scrim and stay interactive. -->
	<main
		id="main-content"
		tabindex="-1"
		inert={sidebar.mobileOpen}
		class={cn(
			'flex-1 min-w-0 flex flex-col overflow-x-clip md:pl-[var(--sidebar-rail-width)]',
			'transition-[padding] duration-fast motion-reduce:transition-none',
			chatDocked && 'md:pr-[28rem]',
			sidebar.pinned && 'beside-sidebar'
		)}
	>
		{#if announcements.length > 0}
			<AnnouncementBanner {announcements} />
		{/if}
		{@render children?.()}

		{#if !immersive}
			<Footer />
		{/if}
	</main>
</div>

<ConsentBanner />

<ToastContainer />

{#if CommandPalette}
	<CommandPalette
		bind:open={modals.quickSearchOpen}
		bind:query={searchQuery}
		items={searchItems}
		mode="search"
		loading={search.status === 'loading'}
		failed={search.status === 'error'}
	/>
{/if}

<!-- AI assistant chatbot: persistent, minimizable, non-modal. Stays mounted while the
	thread is alive (open|minimized) and no page shows it in place; the live Chat lives in
	the chatbot-session singleton. -->
{#if ChatbotComponent && chatbotConversation.phase !== 'closed' && !chatbotConversation.embedded}
	<svelte:component this={ChatbotComponent} />
{/if}

{#if ShortcutsDialog}
	<ShortcutsDialog />
{/if}

<SessionMonitor />

<style>
	@media (min-width: 1024px) {
		main.beside-sidebar,
		:global(:root[data-sidebar-restore]) main {
			padding-left: var(--sidebar-expanded-width);
		}
	}

	:global(:root[data-sidebar-restore]) main {
		transition: none;
	}
</style>
