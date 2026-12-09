/**
 * The voice Read aloud may use for a language: one the browser reports as on-device
 * (`SpeechSynthesisVoice.localService`). A network voice would send the page's text to a speech
 * service, so it is never chosen, not even as a fallback: no local voice means no reading.
 */

/** The part of `SpeechSynthesisVoice` the choice reads. */
export interface VoiceCandidate {
	lang: string;
	localService: boolean;
	default: boolean;
}

/**
 * The best on-device voice for a BCP 47 language: the exact tag before the language alone, the
 * browser's default before the rest. Null when the device has none.
 */
export function localVoiceFor<V extends VoiceCandidate>(voices: readonly V[], lang: string): V | null {
	const wanted = tag(lang);
	const language = wanted.split('-')[0];
	const local = voices.filter((voice) => voice.localService);
	const exact = local.filter((voice) => tag(voice.lang) === wanted);
	const sameLanguage = local.filter((voice) => tag(voice.lang).split('-')[0] === language);
	return (
		exact.find((voice) => voice.default) ??
		exact[0] ??
		sameLanguage.find((voice) => voice.default) ??
		sameLanguage[0] ??
		null
	);
}

function tag(lang: string): string {
	return lang.trim().replace(/_/g, '-').toLowerCase();
}
