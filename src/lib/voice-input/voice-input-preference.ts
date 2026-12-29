import { isDictationLanguage } from './dictation-language.ts';
import type { TranscriptionPathId } from './transcription-path.ts';

const PREFERENCE_KEY = 'v10r:voice-input';
const PATH_IDS: readonly unknown[] = ['on-device', 'browser-service', 'site-service'] satisfies TranscriptionPathId[];

/** A path in here was chosen by the person, which for a path that sends audio away is their agreement. */
export interface VoiceInputPreference {
	path?: TranscriptionPathId;
	language?: string;
}

export function storedVoiceInputPreference(): VoiceInputPreference {
	try {
		const stored = JSON.parse(localStorage.getItem(PREFERENCE_KEY) ?? '{}') as Record<string, unknown> | null;
		return {
			path: PATH_IDS.includes(stored?.path) ? (stored?.path as TranscriptionPathId) : undefined,
			language: isDictationLanguage(stored?.language) ? stored?.language : undefined,
		};
	} catch {
		return {};
	}
}

export function storeVoiceInputPreference(preference: VoiceInputPreference): void {
	try {
		localStorage.setItem(PREFERENCE_KEY, JSON.stringify(preference));
	} catch {}
}
