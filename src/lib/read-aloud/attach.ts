/**
 * Read aloud on a page: reveals the controls inside a root once script runs, and starts narration
 * on a reader's activation. The narration module loads on the first activation, not at startup.
 * Without script the controls stay hidden and the prose reads as before; without speech synthesis
 * they show as unavailable. Nothing ever starts on its own.
 */
import { NAME_FOR, showReadAloudState } from './control-state.ts';
import type { Narration } from './narration.ts';
import { SECTION_PLACEHOLDER } from './prose.ts';

let narration: Promise<Narration> | undefined;

export function speechSynthesisSupported(): boolean {
	return typeof window !== 'undefined' && 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
}

/** Reveal and wire the controls under `root`; the returned function detaches and stops any reading. */
export function attachReadAloud(root: HTMLElement): () => void {
	const supported = speechSynthesisSupported();
	const template = root.querySelector('template[data-read-aloud-template]') as HTMLTemplateElement | null;
	const model = template?.content.firstElementChild as HTMLElement | null | undefined;
	for (const control of root.querySelectorAll<HTMLElement>('[data-read-aloud]')) {
		if (model && !control.firstChild) dress(control, model);
		// The state, and with it the accessible name, is set as the control appears: a hidden control
		// needs neither, so the HTML carries each name once, as data.
		showReadAloudState(control, supported ? 'idle' : 'unavailable');
		control.hidden = false;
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

/**
 * A control placed by the markdown pipeline holds only its target; it takes its look, words and
 * names from the document's template, each name naming the section its heading titles.
 */
function dress(control: HTMLElement, model: HTMLElement): void {
	const heading = document.getElementById(control.dataset.readAloud?.split(' ')[0] ?? '')?.textContent?.trim() ?? '';
	control.className = model.className;
	control.replaceChildren(...[...model.childNodes].map((node) => node.cloneNode(true)));
	for (const key of Object.values(NAME_FOR)) {
		const name = model.dataset[key];
		if (name) control.dataset[key] = name.replace(SECTION_PLACEHOLDER, heading);
	}
}

/** Stop any reading: on a change of view, route or page. Loads nothing when nothing was read. */
export function stopReadAloud(): void {
	void narration?.then((loaded) => loaded.stop());
}
