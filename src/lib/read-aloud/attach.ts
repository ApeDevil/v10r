/**
 * Read aloud on a page: reveals the controls inside a root once script runs, and starts narration
 * on a reader's activation. The narration module loads on the first activation, not at startup.
 * Without script the controls stay hidden and the prose reads as before; without speech synthesis
 * they offer Voice setup, which opens Voice Assistance. Nothing ever starts on its own.
 */
import { NAME_FOR, showReadAloudState } from './control-state.ts';
import type { Narration } from './narration.ts';
import { SECTION_PLACEHOLDER } from './prose.ts';

let narration: Promise<Narration> | undefined;

const HEADINGS = 'h1, h2, h3, h4, h5, h6';

/** Reveal and wire the controls under `root`; the returned function detaches and stops any reading. */
export function attachReadAloud(root: HTMLElement): () => void {
	// Called in the browser only (an effect), so `window` is there.
	const supported = 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
	// The section model first, the whole-document model second (`narrationTemplate`).
	const models = (root.querySelector('template[data-read-aloud-template]') as HTMLTemplateElement | null)?.content
		.children;
	for (const control of root.querySelectorAll<HTMLElement>('[data-read-aloud]')) {
		const model = models?.[control.dataset.readAloudWhole === undefined ? 0 : 1] as HTMLElement | undefined;
		if (model && !control.firstChild) dress(control, model);
		// The state, and with it the accessible name, is set as the control appears: a hidden control
		// needs neither, so the HTML carries each name once, as data.
		showReadAloudState(control, supported ? 'idle' : 'unavailable');
		control.hidden = false;
	}
	const onClick = (event: MouseEvent) => {
		const control = (event.target as Element | null)?.closest<HTMLElement>('[data-read-aloud]');
		if (!control || !root.contains(control)) return;
		if (!supported) return void import('./narration.ts').then((module) => module.showVoiceAssistance(control));
		void loadNarration().then((loaded) => loaded.activate(control));
	};
	root.addEventListener('click', onClick);
	const onPageHide = () => stopReadAloud();
	window.addEventListener('pagehide', onPageHide);
	return () => {
		root.removeEventListener('click', onClick);
		window.removeEventListener('pagehide', onPageHide);
		stopReadAloud(root);
		document.querySelector<HTMLDialogElement>('dialog[open][data-voice-assistance]')?.close();
	};
}

/**
 * A control placed in the build holds only its target; it takes its look, words and names from the
 * template, each name naming what it reads: the label it carries, or else its first target's
 * heading (a section's own, a document's title).
 */
function dress(control: HTMLElement, model: HTMLElement): void {
	const first = document.getElementById(control.dataset.readAloud?.split(' ')[0] ?? '');
	const heading =
		control.dataset.readAloudSection ??
		(first?.matches(HEADINGS) ? first : first?.querySelector(HEADINGS))?.textContent?.trim() ??
		'';
	control.className = model.className;
	control.replaceChildren(...[...model.childNodes].map((node) => node.cloneNode(true)));
	for (const key of Object.values(NAME_FOR)) {
		const name = model.dataset[key];
		if (name) control.dataset[key] = name.replace(SECTION_PLACEHOLDER, heading);
	}
}

/** The page's one narration, loaded on the first activation of any control. */
export function loadNarration(): Promise<Narration> {
	narration ??= import('./narration.ts').then((module) => module.browserNarration());
	return narration;
}

/**
 * Stop any reading: on a change of view, route or page. Loads nothing when nothing was read. With
 * `within`, a reading started from a control elsewhere on the page goes on.
 */
export function stopReadAloud(within?: HTMLElement): void {
	void narration?.then((loaded) => loaded.stop(within));
}
