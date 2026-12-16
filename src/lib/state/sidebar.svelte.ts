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

export const SIDEBAR_STORAGE_KEY = 'sidebar-state';
const SIDEBAR_CTX = Symbol('sidebar');
const BROADCAST_CHANNEL = 'sidebar-width';

/** The persisted rail/pin preference, or none when absent or unreadable. */
function storedLayout(): { expanded?: boolean; pinned?: boolean } | null {
	if (!browser) return null;
	try {
		return JSON.parse(localStorage.getItem(SIDEBAR_STORAGE_KEY) ?? 'null');
	} catch {
		return null;
	}
}

/**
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
				localStorage.setItem(SIDEBAR_STORAGE_KEY, JSON.stringify({ expanded: state.expanded, pinned: state.pinned }));
			} catch {
				// Storage unavailable (private mode): the preference lasts this page only.
			}
		}
	});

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

				const bc = new BroadcastChannel(BROADCAST_CHANNEL);
				bc.postMessage(clamped);
				bc.close();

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
 * Call this in root layout.
 */
export function setSidebarContext(initialWidth?: number) {
	const sidebar = createSidebarState(initialWidth);
	setContext(SIDEBAR_CTX, sidebar);
	return sidebar;
}

export function getSidebar() {
	return getContext<ReturnType<typeof createSidebarState>>(SIDEBAR_CTX);
}
