import type { Page } from '@playwright/test';

export interface Spoken {
	text: string;
	lang: string;
	voice: string | undefined;
	rate: number;
}

export interface SpeechOptions {
	/** The voices listed; `localService` true means on-device. `voiceURI` is the name unless given. */
	voices?: Array<{ name: string; lang: string; localService: boolean; default?: boolean; voiceURI?: string }>;
	/** List no voices until `voiceschanged`, after this many milliseconds. */
	lateMs?: number;
	/** Keep each utterance speaking until the spec ends it. */
	hold?: boolean;
	/** No speech synthesis at all. */
	absent?: boolean;
}

export const ON_DEVICE = [
	{ name: 'Device English', lang: 'en-US', localService: true, default: true },
	{ name: 'Device German', lang: 'de-DE', localService: true },
	{ name: 'Device Russian', lang: 'ru-RU', localService: true },
];

export function speech(page: Page, options: SpeechOptions = {}) {
	return page.addInitScript((options: SpeechOptions) => {
		if (options.absent) {
			delete (window as unknown as Record<string, unknown>).speechSynthesis;
			return;
		}
		type Utterance = {
			text: string;
			lang: string;
			voice: { name: string } | null;
			rate: number;
			onboundary: ((event: unknown) => void) | null;
			onend: ((event: unknown) => void) | null;
			onerror: ((event: unknown) => void) | null;
		};
		const listeners = new Map<string, Set<(event: Event) => void>>();
		let listed = options.lateMs ? [] : (options.voices ?? []);
		let current: Utterance | null = null;
		const record = { spoken: [] as Array<Record<string, unknown>>, cancels: 0, speaking: false, voiceLists: 0 };
		const fire = (type: string) => {
			for (const listener of listeners.get(type) ?? []) listener(new Event(type));
		};
		const settle = (how: 'end' | 'fail') => {
			const utterance = current;
			current = null;
			record.speaking = false;
			if (how === 'end') utterance?.onend?.({});
			else utterance?.onerror?.({ error: 'synthesis-failed' });
		};
		Object.assign(window, {
			__speech: {
				record,
				end: () => settle('end'),
				fail: () => settle('fail'),
				/** The voice reaches the word at this character of the utterance being spoken. */
				boundary: (charIndex: number) => current?.onboundary?.({ name: 'word', charIndex }),
				listVoices: (voices: SpeechOptions['voices']) => {
					listed = voices ?? [];
					fire('voiceschanged');
				},
			},
			SpeechSynthesisUtterance: class {
				lang = '';
				voice = null;
				rate = 1;
				onboundary = null;
				onend = null;
				onerror = null;
				constructor(public text: string) {}
			},
		});
		Object.defineProperty(window, 'speechSynthesis', {
			configurable: true,
			value: {
				getVoices: () => {
					record.voiceLists += 1;
					return listed.map((voice) => ({ default: false, voiceURI: voice.name, ...voice }));
				},
				speak(utterance: Utterance) {
					record.spoken.push({
						text: utterance.text,
						lang: utterance.lang,
						voice: utterance.voice?.name,
						rate: utterance.rate,
					});
					current = utterance;
					record.speaking = true;
					if (!options.hold)
						setTimeout(() => {
							if (current === utterance) settle('end');
						}, 5);
				},
				cancel() {
					record.cancels += 1;
					const utterance = current;
					current = null;
					record.speaking = false;
					utterance?.onerror?.({ error: 'interrupted' });
				},
				addEventListener(type: string, listener: (event: Event) => void) {
					listeners.set(type, (listeners.get(type) ?? new Set()).add(listener));
				},
				removeEventListener(type: string, listener: (event: Event) => void) {
					listeners.get(type)?.delete(listener);
				},
			},
		});
		if (options.lateMs)
			setTimeout(() => {
				listed = options.voices ?? [];
				fire('voiceschanged');
			}, options.lateMs);
	}, options);
}

export type SpeechRecord = { spoken: Spoken[]; cancels: number; speaking: boolean; voiceLists: number };
export const recordOf = (page: Page) =>
	page.evaluate(() => (window as unknown as { __speech: { record: SpeechRecord } }).__speech.record);
