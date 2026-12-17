/**
 * What the browser's speech synthesis can do for one reading target, as Voice Assistance reports it.
 * Read only from what the browser exposes (its API and voice list); it never infers what the
 * operating system has installed.
 */
import { localVoiceFor, primaryLanguage, type VoiceCandidate } from './local-voice.ts';

export type VoiceCondition = 'unsupported' | 'pending' | 'empty' | 'remote' | 'missing' | 'error' | 'ready';

export interface VoiceReport {
	condition: VoiceCondition;
	local: number;
	remote: number;
	/** The target's languages (primary subtags), each once, in reading order. */
	languages: string[];
	/** Those of `languages` without an on-device voice. */
	missing: string[];
}

export interface VoiceSituation {
	supported: boolean;
	pending?: boolean;
	voices: readonly VoiceCandidate[];
	languages: readonly string[];
	/** Languages a downloaded voice the reader chose speaks, kept in this browser. */
	served?: readonly string[];
	/** The error code of the last failed utterance (`SpeechSynthesisErrorEvent.error`), if any. */
	error?: string;
}

export function reportVoices({
	supported,
	pending,
	voices,
	languages,
	served = [],
	error,
}: VoiceSituation): VoiceReport {
	const needed = [...new Set(languages.map(primaryLanguage))];
	const local = voices.filter((voice) => voice.localService).length;
	const missing = needed.filter((language) => !served.includes(language) && !localVoiceFor(voices, language));
	const condition: VoiceCondition = !supported
		? 'unsupported'
		: pending
			? 'pending'
			: voices.length === 0 && missing.length > 0
				? 'empty'
				: local === 0 && missing.length > 0
					? 'remote'
					: missing.length > 0
						? 'missing'
						: error
							? 'error'
							: 'ready';
	return { condition, local, remote: voices.length - local, languages: needed, missing };
}
