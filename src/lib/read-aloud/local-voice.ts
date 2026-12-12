/**
 * The voice Read aloud may use for a language: one the browser reports as on-device
 * (`SpeechSynthesisVoice.localService`). A network voice would send the page's text to a speech
 * service, so it is never chosen, not even as a fallback: no local voice means no reading.
 */

export const VOICE_WAIT_MS = 1500;

/** The part of `SpeechSynthesisVoice` the choice reads. */
export interface VoiceCandidate {
	lang: string;
	localService: boolean;
	default: boolean;
	voiceURI?: string;
}

/**
 * The best on-device voice for a BCP 47 language: the reader's chosen voice while it is still
 * on-device and of that language, then the exact tag before the language alone, the browser's
 * default before the rest. Null when the device has none.
 */
export function localVoiceFor<V extends VoiceCandidate>(voices: readonly V[], lang: string, chosen?: string): V | null {
	const wanted = tag(lang);
	const language = primaryLanguage(wanted);
	const local = voices.filter((voice) => voice.localService);
	const exact = local.filter((voice) => tag(voice.lang) === wanted);
	const sameLanguage = local.filter((voice) => primaryLanguage(voice.lang) === language);
	return (
		sameLanguage.find((voice) => chosen && voice.voiceURI === chosen) ??
		exact.find((voice) => voice.default) ??
		exact[0] ??
		sameLanguage.find((voice) => voice.default) ??
		sameLanguage[0] ??
		null
	);
}

export function primaryLanguage(lang: string): string {
	return tag(lang).split('-')[0];
}

export function listedVoices(
	synth: Pick<SpeechSynthesis, 'getVoices' | 'addEventListener'>,
): Promise<SpeechSynthesisVoice[]> {
	const now = synth.getVoices();
	if (now.length > 0) return Promise.resolve(now);
	return new Promise((resolve) => {
		const done = () => resolve(synth.getVoices());
		setTimeout(done, VOICE_WAIT_MS);
		synth.addEventListener('voiceschanged', done, { once: true });
	});
}

function tag(lang: string): string {
	return lang.trim().replace(/_/g, '-').toLowerCase();
}
