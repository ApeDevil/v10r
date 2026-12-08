/**
 * Read aloud's narration: speaks one reading target at a time with the browser's own speech
 * synthesis and an on-device voice per language, and keeps every control's state true to it.
 * Loaded only when a reader first activates a control (`attach.ts`), so no page pays for it at
 * startup. Nothing leaves the device: no endpoint, no upload, no network voice, no storage.
 */
import { readAloudStateOf, showReadAloudState } from './control-state.ts';
import { localVoiceFor } from './local-voice.ts';
import { readableSegments } from './readable-text.ts';

/** How long a first activation waits for a browser that lists its voices late (`voiceschanged`). */
export const VOICE_WAIT_MS = 1500;

/** The parts of the Web Speech API narration uses, injectable for tests. */
export interface SpeechPlatform {
	synth: Pick<SpeechSynthesis, 'speak' | 'cancel' | 'getVoices' | 'addEventListener' | 'removeEventListener'>;
	utterance: (text: string) => SpeechSynthesisUtterance;
	document: Document;
}

export interface Narration {
	/** Start reading the control's target, or stop it when that control is the one reading. */
	activate(control: HTMLElement): Promise<void>;
	/** Stop whatever is being read; the control returns to idle. */
	stop(): void;
}

export function createNarration(platform: SpeechPlatform): Narration {
	const { synth, document } = platform;
	/** Bumped by every start and stop, so callbacks of an earlier reading change nothing. */
	let turn = 0;
	let reading: HTMLElement | null = null;

	// A voice installed or listed later can serve a control that found none.
	synth.addEventListener('voiceschanged', () => {
		for (const control of document.querySelectorAll<HTMLElement>('[data-read-aloud-state="unavailable"]'))
			showReadAloudState(control, 'idle');
	});

	function stop() {
		turn += 1;
		if (reading) showReadAloudState(reading, 'idle');
		reading = null;
		synth.cancel();
	}

	async function activate(control: HTMLElement) {
		if (readAloudStateOf(control) === 'reading') return stop();
		stop();
		const mine = turn;
		const targets = (control.dataset.readAloud ?? '').split(/\s+/).flatMap((id) => document.getElementById(id) ?? []);
		const segments = readableSegments(targets, document.documentElement.lang || 'en');
		if (segments.length === 0) return;

		const voices = await listedVoices();
		if (mine !== turn) return;
		const spoken = segments.map((segment) => ({ ...segment, voice: localVoiceFor(voices, segment.lang) }));
		if (spoken.some((segment) => !segment.voice)) return showReadAloudState(control, 'unavailable');

		reading = control;
		showReadAloudState(control, 'reading');
		const next = (index: number) => {
			if (mine !== turn) return;
			const segment = spoken[index];
			if (!segment) return finish();
			const utterance = platform.utterance(segment.text);
			utterance.lang = segment.lang;
			utterance.voice = segment.voice;
			utterance.onend = () => next(index + 1);
			// A failed utterance ends the reading; the control never stays on Stop.
			utterance.onerror = () => finish();
			synth.speak(utterance);
		};
		const finish = () => {
			if (mine !== turn) return;
			turn += 1;
			showReadAloudState(control, 'idle');
			reading = null;
		};
		next(0);
	}

	/** The voices, waiting a moment for a browser that lists them only after asking. */
	function listedVoices(): Promise<SpeechSynthesisVoice[]> {
		const now = synth.getVoices();
		if (now.length > 0) return Promise.resolve(now);
		return new Promise((resolve) => {
			const done = () => {
				clearTimeout(timer);
				synth.removeEventListener('voiceschanged', done);
				resolve(synth.getVoices());
			};
			const timer = setTimeout(done, VOICE_WAIT_MS);
			synth.addEventListener('voiceschanged', done);
		});
	}

	return { activate, stop };
}

/** The narration of this document, over the browser's own speech synthesis. */
export function browserNarration(): Narration {
	return createNarration({
		synth: window.speechSynthesis,
		utterance: (text) => new SpeechSynthesisUtterance(text),
		document,
	});
}
