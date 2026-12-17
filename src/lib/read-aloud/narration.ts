/**
 * Read aloud's narration: speaks one reading target at a time with the browser's own speech
 * synthesis and an on-device voice per language, and keeps every control's state true to it.
 * Loaded only when a reader first activates a control (`attach.ts`), so no page pays for it at
 * startup. Nothing leaves the device: no endpoint, no upload, no network voice. The downloaded voice
 * (`provisioned-voice.ts`) speaks only where the reader chose it, from this browser's storage.
 *
 * While a reading plays, the page's reading controls (`ReadAloudPlayer.svelte`, from its
 * `template[data-read-aloud-player]`) sit beside the control: pause and resume, and the speed.
 * Neither relies on the platform's own `pause()`, which some browsers ignore or end a reading
 * with: pausing cancels the block being spoken and remembers the last word the voice reached
 * (`boundary`), resuming speaks the block again from that word, and a new speed does the same at
 * once. A voice that reports no word boundaries resumes at the start of its block.
 *
 * A reading that finds no on-device voice for one of its languages, or fails, opens Voice
 * Assistance (`voice-assistance.ts`, in the same chunk); so does the player's settings control, after
 * pausing. Its previews speak through this narration (`preview`), so a preview and a reading never
 * overlap. The voice of each block is chosen as it is spoken, so a voice chosen while paused
 * applies on resume.
 */
import { showReadAloudState } from './control-state.ts';
import { listedVoices, localVoiceFor, primaryLanguage } from './local-voice.ts';
import { readableSegments } from './readable-text.ts';
import { READING_RATES } from './reading-rate.ts';
import { showVoiceAssistance, type VoiceView } from './voice-assistance.ts';
import { PROVISIONED_CHOICES, storedVoiceChoices } from './voice-choice.ts';

export { showVoiceAssistance };

/** The parts of the Web Speech API narration uses, injectable for tests. */
export interface SpeechPlatform {
	synth: Pick<SpeechSynthesis, 'speak' | 'cancel' | 'getVoices' | 'addEventListener' | 'removeEventListener'>;
	utterance: (text: string) => SpeechSynthesisUtterance;
	document: Document;
}

export interface Narration {
	/**
	 * Start reading the control's target, from its block at or after `from` when given, or stop it
	 * when that control is the one reading.
	 */
	activate(control: HTMLElement, from?: Element): Promise<void>;
	/** Stop whatever is being read; the control returns to idle. */
	stop(): void;
	/** Open Voice Assistance for the control, on `view`; a playing reading pauses first. */
	assist(control: HTMLElement, view?: VoiceView): void;
}

/** What Voice Assistance asks of the narration that opened it. */
export interface NarrationVoices {
	synth: Pick<SpeechSynthesis, 'getVoices' | 'addEventListener' | 'removeEventListener'>;
	/** The languages of a control's target, one per block, in reading order. */
	languagesOf(control: HTMLElement): string[];
	/** Speak `text` once with `voice`, the downloaded voice when `provisioned`, ending any other speech first. */
	preview(voice: SpeechSynthesisVoice | 'provisioned', text: string): void;
	/** End any speech: a reading pauses, a preview stops. */
	hush(): void;
	/** The error code of the last utterance that failed, until Voice Assistance clears it. */
	error?: string;
}

export function createNarration(platform: SpeechPlatform): Narration {
	const { synth, document } = platform;
	const segmentsOf = (control: HTMLElement) =>
		readableSegments(
			(control.dataset.readAloud ?? '').split(/\s+/).flatMap((id) => document.getElementById(id) ?? []),
			document.documentElement.lang || 'en',
		);
	const voiceFor = (lang: string) =>
		localVoiceFor(synth.getVoices(), lang, storedVoiceChoices()[primaryLanguage(lang)]);
	const choosesProvisioned = (lang: string) => {
		const language = primaryLanguage(lang);
		return (
			PROVISIONED_CHOICES[language] !== undefined && storedVoiceChoices()[language] === PROVISIONED_CHOICES[language]
		);
	};
	/** The downloaded voice's module once a reading or a preview asked for it, and whether this reading uses it. */
	let engine: typeof import('./provisioned-voice.ts') | null = null;
	let withProvisioned = false;
	async function readyProvisioned(): Promise<boolean> {
		engine ??= await import('./provisioned-voice.ts');
		return engine.provisionedVoiceReady();
	}
	const speakerFor = (lang: string) =>
		withProvisioned && choosesProvisioned(lang) ? ('provisioned' as const) : voiceFor(lang);
	const voices: NarrationVoices = {
		synth,
		languagesOf: (control) => segmentsOf(control).map((segment) => segment.lang),
		preview(voice, text) {
			hush();
			if (voice === 'provisioned') {
				const token = {};
				current = token;
				void readyProvisioned().then((ready) => {
					if (ready && current === token) void engine?.speakProvisioned(text, 1);
				});
				return;
			}
			const said = platform.utterance(text);
			said.lang = voice.lang;
			said.voice = voice;
			synth.speak(said);
		},
		hush() {
			const pause = player?.firstElementChild as HTMLElement | undefined;
			if (reading && pause && !(pause.firstElementChild as HTMLElement).hidden) pause.click();
			else hush();
		},
	};
	const assist = (control: HTMLElement, view?: VoiceView) => {
		voices.hush();
		void showVoiceAssistance(control, voices, view);
	};
	/**
	 * The control whose reading this is, from its activation on: a reading still waiting for voices
	 * starts nothing once another control or a stop has taken its place.
	 */
	let reading: HTMLElement | null = null;
	/** The one utterance (or downloaded-voice passage) being spoken; what any other reports changes nothing. */
	let current: object | null = null;
	let player: HTMLElement | undefined;
	let blocks: Array<{ text: string; lang: string }> = [];
	/** Where the reading is: the block, and the character of the last word the voice reached in it. */
	let at = 0;
	let mark = 0;
	/** The speed, an index into `READING_RATES`, kept for the page's life. */
	let rate = 0;

	// A voice installed or listed later can serve a control that found none.
	synth.addEventListener('voiceschanged', () => {
		for (const control of document.querySelectorAll<HTMLElement>('[data-read-aloud-state="unavailable"]'))
			if (segmentsOf(control).every((segment) => voiceFor(segment.lang))) showReadAloudState(control, 'idle');
	});

	function hush() {
		current = null;
		synth.cancel();
		engine?.stopProvisioned();
	}

	function stop() {
		if (reading) {
			// Focus on a reading control that goes away returns to the control that started it.
			if (player?.contains(document.activeElement)) reading.focus();
			showReadAloudState(reading, 'idle');
		}
		player?.remove();
		reading = null;
		hush();
	}

	/** Speak from the current block and word on, at the current speed. */
	function speak() {
		const block = blocks[at];
		if (!block) return stop();
		const voice = speakerFor(block.lang);
		if (!voice) return fail();
		if (voice === 'provisioned') return speakProvisioned(block.text.slice(mark));
		const from = mark;
		const said = platform.utterance(block.text.slice(from));
		said.lang = block.lang;
		said.voice = voice;
		said.rate = READING_RATES[rate];
		said.onboundary = (event) => {
			if (said === current) mark = from + event.charIndex;
		};
		said.onend = () => {
			if (said !== current) return;
			at += 1;
			mark = 0;
			speak();
		};
		// A failed utterance ends the reading; the control never stays on Stop.
		said.onerror = (event) => {
			if (said === current) fail(event.error);
		};
		current = said;
		synth.speak(said);
	}

	/** The downloaded voice reports no word boundaries: a pause or a new speed resumes its block from the start. */
	function speakProvisioned(text: string) {
		const token = {};
		current = token;
		mark = 0;
		void engine?.speakProvisioned(text, READING_RATES[rate]).then((end) => {
			if (current !== token) return;
			if (end === 'failed') return fail('provisioned-voice');
			at += 1;
			speak();
		});
	}

	/** End the reading, keep why, and open Voice Assistance on the control that read. */
	function fail(error?: string) {
		const control = reading;
		stop();
		voices.error = error;
		if (control) assist(control);
	}

	async function activate(control: HTMLElement, from?: Element) {
		// Its own control stops a reading (it shows Stop), or a start still waiting for voices.
		if (control === reading) return stop();
		stop();
		if (control.dataset.readAloudState === 'unavailable') return assist(control);
		voices.error = undefined;
		const all = segmentsOf(control);
		const start = from ? all.findIndex((segment) => startsAt(segment.block, from)) : 0;
		const segments = all.slice(Math.max(start, 0));
		if (start < 0 || segments.length === 0) return;

		reading = control;
		await listedVoices(synth);
		withProvisioned = segments.some((segment) => choosesProvisioned(segment.lang)) && (await readyProvisioned());
		if (reading !== control) return;
		if (segments.some((segment) => !speakerFor(segment.lang))) {
			reading = null;
			showReadAloudState(control, 'unavailable');
			return assist(control);
		}
		blocks = segments;

		at = 0;
		mark = 0;
		showReadAloudState(control, 'reading');
		showPlayer(control);
		speak();
	}

	/**
	 * The page's reading controls, fresh from its template, beside the control reading; none without
	 * one. Pause first, then the speed: its words, then one span per speed of `READING_RATES`; then
	 * the voice settings, which pause the reading before opening Voice Assistance.
	 */
	function showPlayer(control: HTMLElement) {
		const shown = document
			.querySelector<HTMLTemplateElement>('template[data-read-aloud-player]')
			?.content.firstElementChild?.cloneNode(true) as HTMLElement | undefined;
		player = shown;
		if (!shown) return;
		const [pause, speed, settings] = shown.children as HTMLCollectionOf<HTMLElement>;
		const showRate = () => {
			for (const [index, pace] of [...(speed.children as HTMLCollectionOf<HTMLElement>)].entries())
				pace.hidden = index > 0 && index - 1 !== rate;
		};
		showRate();
		// Pause's parts come in pairs, one of each pair shown: pausing swaps them all.
		const playing = () => !(pause.firstElementChild as HTMLElement).hidden;
		pause.onclick = () => {
			for (const part of pause.children as HTMLCollectionOf<HTMLElement>) part.hidden = !part.hidden;
			hush();
			if (playing()) speak();
		};
		if (settings) settings.onclick = () => assist(control, 'voices');
		speed.onclick = () => {
			rate = (rate + 1) % READING_RATES.length;
			showRate();
			// A new speed applies at once, from the word the voice reached; while paused, on resume.
			if (playing()) {
				hush();
				speak();
			}
		};
		control.after(shown);
	}

	return { activate, stop, assist };
}

/** The first block a reading from `from` speaks: the block itself, one inside it or around it, or the next one after it. */
function startsAt(block: Element, from: Element): boolean {
	return (
		block === from || from.contains(block) || block.contains(from) || Boolean(from.compareDocumentPosition(block) & 4)
	);
}

/** The narration of this document, over the browser's own speech synthesis. */
export function browserNarration(): Narration {
	return createNarration({
		synth: window.speechSynthesis,
		utterance: (text) => new SpeechSynthesisUtterance(text),
		document,
	});
}
