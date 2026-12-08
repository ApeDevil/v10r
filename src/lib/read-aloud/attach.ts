/**
 * Read aloud on a page: reveals the controls inside a root once script runs, and starts narration
 * on a reader's activation. The narration module loads on the first activation, not at startup.
 * Without script the controls stay hidden and the prose reads as before; without speech synthesis
 * they show as unavailable. Nothing ever starts on its own.
 */
import { showReadAloudState } from './control-state.ts';
import type { Narration } from './narration.ts';

let narration: Promise<Narration> | undefined;

export function speechSynthesisSupported(): boolean {
	return typeof window !== 'undefined' && 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
}

/** Reveal and wire the controls under `root`; the returned function detaches and stops any reading. */
export function attachReadAloud(root: HTMLElement): () => void {
	const supported = speechSynthesisSupported();
	for (const control of root.querySelectorAll<HTMLElement>('[data-read-aloud]')) {
		control.hidden = false;
		if (!supported) showReadAloudState(control, 'unavailable');
	}
	const onClick = (event: MouseEvent) => {
		const control = (event.target as Element | null)?.closest<HTMLElement>('[data-read-aloud]');
		if (!supported || !control || !root.contains(control)) return;
		narration ??= import('./narration.ts').then((module) => module.browserNarration());
		void narration.then((loaded) => loaded.activate(control));
	};
	root.addEventListener('click', onClick);
	window.addEventListener('pagehide', stopReadAloud);
	return () => {
		root.removeEventListener('click', onClick);
		window.removeEventListener('pagehide', stopReadAloud);
		stopReadAloud();
	};
}

/** Stop any reading: on a change of view, route or page. Loads nothing when nothing was read. */
export function stopReadAloud(): void {
	void narration?.then((loaded) => loaded.stop());
}
