/**
 * The shell's app-level dialogs — quick search, keyboard shortcuts, session expiry — and which
 * one is open. Context-scoped (SSR-safe).
 *
 * Contract (Stage 8D, F-11): these three are EXCLUSIVE AMONG THEMSELVES — opening one closes
 * the other (session expiry must replace a search, never queue behind it). That is a policy for
 * this set only, not the overlay model: every other dialog, drawer, menu and popover is owned by
 * the component that opens it, and all of them, these three included, take their dismissal order
 * from `layer-stack.svelte.ts` (one Escape closes the top layer; a dialog opened from a drawer
 * stacks on it and closing it returns to the drawer). The full overlay contract — ownership,
 * stacking, dismissal and focus per overlay kind — is in `docs/blueprint/state.md` ("Overlays").
 */

import { getContext, setContext } from 'svelte';

type ModalId = 'quickSearch' | 'shortcuts' | 'sessionExpiry' | null;

const MODALS_CTX = Symbol('modals');

/** Create the app-dialog state: at most one of the shell's app-level dialogs is open. */
export function createModalState() {
	let activeModal = $state<ModalId>(null);
	let modalData = $state<Record<string, unknown>>({});

	return {
		get active() {
			return activeModal;
		},

		isOpen(id: ModalId) {
			return activeModal === id;
		},

		open(id: ModalId, data?: Record<string, unknown>) {
			activeModal = id;
			if (data) {
				modalData = data;
			}
		},

		toggle(id: ModalId) {
			activeModal = activeModal === id ? null : id;
		},

		close() {
			activeModal = null;
			modalData = {};
		},

		getData<T>(key: string): T | undefined {
			return modalData[key] as T;
		},

		/** Bindable getter/setter for command palette dialog */
		get quickSearchOpen() {
			return activeModal === 'quickSearch';
		},
		set quickSearchOpen(value: boolean) {
			activeModal = value ? 'quickSearch' : null;
			if (!value) modalData = {};
		},
	};
}

/**
 * Set modals context in component tree.
 * Call this in root layout.
 */
export function setModalsContext() {
	const modals = createModalState();
	setContext(MODALS_CTX, modals);
	return modals;
}

/**
 * Get modals state from context.
 * Use this in child components.
 */
export function getModals() {
	return getContext<ReturnType<typeof createModalState>>(MODALS_CTX);
}
