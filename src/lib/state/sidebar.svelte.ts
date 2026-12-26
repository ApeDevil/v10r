import { getContext, setContext } from 'svelte';
import { MediaQuery } from 'svelte/reactivity';
import { apiFetch } from '#lib/api.ts';
import { setCookie } from '#lib/utils/cookies.ts';
import { browser } from '$app/env';
import { clampSidebarWidth, SIDEBAR_WIDTH, sidebarGeometry } from './sidebar-width';

interface SidebarState {
	choice: boolean | null; // The visitor's own open/closed choice, null until made — persisted, this device
	peeking: boolean; // Expanded by a hover or a tap — transient interaction, never persisted
	mobileOpen: boolean; // Drawer open (mobile) — transient interaction, never persisted
	expandedWidth: number; // Derived from the width cookie (`sidebar-width.ts` owns it)
}

/** From which viewport width the sidebar can stay open beside the page, and from which it starts open. */
export const SIDEBAR_PIN = { minWidth: 1024, openFrom: 1200 } as const;

export const SIDEBAR_STORAGE_KEY = 'sidebar-state';
const SIDEBAR_CTX = Symbol('sidebar');
const BROADCAST_CHANNEL = 'sidebar-width';

function storedChoice(): boolean | null {
	if (!browser) return null;
	try {
		return JSON.parse(localStorage.getItem(SIDEBAR_STORAGE_KEY) ?? 'null')?.open ?? null;
	} catch {
		return null;
	}
}

function storeChoice(open: boolean) {
	try {
		localStorage.setItem(SIDEBAR_STORAGE_KEY, JSON.stringify({ open }));
	} catch {
		// Storage unavailable (private mode): the choice lasts this page only.
	}
}

/**
 * Use via context to ensure SSR safety. `initialWidth` is the server's read of the width cookie,
 * the one width authority, so SSR, the pre-hydration script and the hydrated state agree.
 */
export function createSidebarState(initialWidth: number = SIDEBAR_WIDTH.default) {
	const state = $state<SidebarState>({
		choice: storedChoice(),
		peeking: false,
		mobileOpen: false,
		expandedWidth: initialWidth,
	});

	const canPin = new MediaQuery(`(min-width: ${SIDEBAR_PIN.minWidth}px)`, false);
	const startsOpen = new MediaQuery(`(min-width: ${SIDEBAR_PIN.openFrom}px)`, false);
	const pinned = $derived(canPin.current && (state.choice ?? startsOpen.current));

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
			return pinned || state.peeking;
		},
		get pinned() {
			return pinned;
		},
		get mobileOpen() {
			return state.mobileOpen;
		},
		get expandedWidth() {
			return state.expandedWidth;
		},

		expand() {
			state.peeking = true;
		},

		collapse() {
			state.peeking = false;
		},

		togglePin() {
			state.choice = !pinned;
			state.peeking = false;
			storeChoice(state.choice);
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
