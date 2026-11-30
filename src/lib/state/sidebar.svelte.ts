/**
 * Sidebar state management (SSR-safe using context pattern)
 */

import { getContext, setContext } from 'svelte';
import { apiFetch } from '#lib/api.ts';
import { setCookie } from '#lib/utils/cookies.ts';
import { browser } from '$app/env';
import { clampSidebarWidth, SIDEBAR_WIDTH, sidebarGeometry } from './sidebar-width';

interface SidebarState {
	expanded: boolean; // Rail vs full sidebar (desktop) — persisted preference, this device
	pinned: boolean; // Stay expanded vs collapse on blur — persisted preference, this device
	mobileOpen: boolean; // Drawer open (mobile) — transient interaction, never persisted
	expandedWidth: number; // Derived from the width cookie (`sidebar-width.ts` owns it)
}

const STORAGE_KEY = 'sidebar-state';
const SIDEBAR_CTX = Symbol('sidebar');
const BROADCAST_CHANNEL = 'sidebar-width';

/** The persisted rail/pin preference, or none when absent or unreadable. */
function storedLayout(): { expanded?: boolean; pinned?: boolean } | null {
	if (!browser) return null;
	try {
		return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
	} catch {
		return null;
	}
}

/**
 * Create sidebar state instance.
 * Use via context to ensure SSR safety. `initialWidth` is the server's read of the width cookie,
 * the one width authority, so SSR, the pre-hydration script and the hydrated state agree.
 */
export function createSidebarState(initialWidth: number = SIDEBAR_WIDTH.default) {
	const parsed = storedLayout();
	const initial: SidebarState = {
		expanded: parsed?.expanded ?? false,
		pinned: parsed?.pinned ?? false,
		mobileOpen: false,
		expandedWidth: initialWidth,
	};

	const state = $state<SidebarState>(initial);

	// Persist the rail/pin preference (the width has its own owner; mobileOpen is transient)
	$effect(() => {
		if (browser) {
			try {
				localStorage.setItem(STORAGE_KEY, JSON.stringify({ expanded: state.expanded, pinned: state.pinned }));
			} catch {
				// Storage unavailable (private mode): the preference lasts this page only.
			}
		}
	});

	// Sync CSS custom properties (expanded + rail)
	$effect(() => {
		if (browser) {
			const el = document.documentElement;
			const { icon, item, rail } = sidebarGeometry(state.expandedWidth);
			el.style.setProperty('--sidebar-expanded-width', `${state.expandedWidth}px`);
			el.style.setProperty('--sidebar-rail-width', `${rail}px`);
			el.style.setProperty('--sidebar-item-size', `${item}px`);
			el.style.setProperty('--sidebar-icon-size', `${icon}px`);
		}
	});

	// Multi-tab sync via BroadcastChannel
	$effect(() => {
		if (!browser) return;
		const bc = new BroadcastChannel(BROADCAST_CHANNEL);
		bc.onmessage = (e) => {
			const width = Number(e.data);
			if (width >= SIDEBAR_WIDTH.min && width <= SIDEBAR_WIDTH.max) {
				state.expandedWidth = width;
			}
		};
		return () => bc.close();
	});

	return {
		get expanded() {
			return state.expanded;
		},
		get pinned() {
			return state.pinned;
		},
		get mobileOpen() {
			return state.mobileOpen;
		},
		get expandedWidth() {
			return state.expandedWidth;
		},

		expand() {
			state.expanded = true;
		},

		collapse() {
			// Only collapse if not pinned
			if (!state.pinned) {
				state.expanded = false;
			}
		},

		togglePin() {
			state.pinned = !state.pinned;
		},

		closeMobile() {
			state.mobileOpen = false;
		},

		toggleMobile() {
			state.mobileOpen = !state.mobileOpen;
		},

		setWidth(px: number) {
			const clamped = clampSidebarWidth(px);
			state.expandedWidth = clamped;

			if (browser) {
				// The owner: the width cookie (read by the server and by app.html before hydration)
				setCookie(SIDEBAR_WIDTH.cookie, String(clamped), { maxAge: 31536000 });

				// Broadcast to other tabs
				const bc = new BroadcastChannel(BROADCAST_CHANNEL);
				bc.postMessage(clamped);
				bc.close();

				// Write-through to the account's copy (fire-and-forget)
				apiFetch('/api/preferences', {
					method: 'POST',
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify({ sidebarWidth: clamped }),
				}).catch(() => {});
			}
		},
	};
}

/**
 * Set sidebar context in component tree.
 * Call this in root layout.
 */
export function setSidebarContext(initialWidth?: number) {
	const sidebar = createSidebarState(initialWidth);
	setContext(SIDEBAR_CTX, sidebar);
	return sidebar;
}

/**
 * Get sidebar state from context.
 * Use this in child components.
 */
export function getSidebar() {
	return getContext<ReturnType<typeof createSidebarState>>(SIDEBAR_CTX);
}
