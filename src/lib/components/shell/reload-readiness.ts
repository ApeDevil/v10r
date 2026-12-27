/**
 * Whether this document can be reloaded without losing input. Focus cannot answer that.
 *
 * The contract is the browser's own: an editor with unsaved work cancels `beforeunload`, as
 * `guardUnsavedChanges` and the desk panels already do. Asking with an event of our own gets
 * that answer without starting to leave.
 */
export type ReloadReadiness = 'ready' | 'unsaved' | 'unknown';

const holdsText = (field: Element) => ('value' in field ? field.value !== '' : (field.textContent ?? '').trim() !== '');

/** Call it while the root layout is being set up, before any page or the router listens. */
export function watchReloadReadiness(page: EventTarget) {
	const edited = new Set<Element>();
	const remember = (event: Event) => edited.add(event.target as Element);
	page.addEventListener('input', remember, true);

	let waived = false;
	// Browsers run `beforeunload` listeners in the order they were added, so this one has to be the first.
	const silenceGuards = (event: Event) => {
		if (waived) event.stopImmediatePropagation();
	};
	page.addEventListener('beforeunload', silenceGuards, true);

	return {
		/** `unknown`: a field someone edited is still on the page, and no editor answers for it. */
		read(): ReloadReadiness {
			if (!page.dispatchEvent(new Event('beforeunload', { cancelable: true }))) return 'unsaved';
			for (const field of edited) if (!field.isConnected) edited.delete(field);
			return [...edited].some(holdsText) ? 'unknown' : 'ready';
		},
		/** The user has agreed to lose the input, so the browser must not ask a second time. */
		waive() {
			waived = true;
		},
		stop() {
			page.removeEventListener('input', remember, true);
			page.removeEventListener('beforeunload', silenceGuards, true);
		},
	};
}
