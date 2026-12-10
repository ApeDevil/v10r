/**
 * The state a Read aloud control shows. The control (`ReadAloud.svelte`) carries its three
 * localized, section-specific names as data, resolved where the page was written; this only
 * switches between them, so no words ship in script.
 */

export type ReadAloudState = 'idle' | 'reading' | 'unavailable';

/** The data attribute holding the accessible name for each state. */
export const NAME_FOR: Readonly<Record<ReadAloudState, string>> = {
	idle: 'readAloudName',
	reading: 'readAloudStopName',
	unavailable: 'readAloudUnavailableName',
};

export function showReadAloudState(control: HTMLElement, state: ReadAloudState): void {
	control.dataset.readAloudState = state;
	const name = control.dataset[NAME_FOR[state]];
	if (name) control.setAttribute('aria-label', name);
	// Still focusable, so its name says why nothing happens; a later voice can bring it back.
	if (state === 'unavailable') control.setAttribute('aria-disabled', 'true');
	else control.removeAttribute('aria-disabled');
}

export function readAloudStateOf(control: HTMLElement): ReadAloudState {
	const state = control.dataset.readAloudState;
	return state === 'reading' || state === 'unavailable' ? state : 'idle';
}
