/**
 * The voice a reader chose per language, kept in this browser only (`localStorage`), never sent
 * anywhere. A stored choice is a hint: `localVoiceFor` honours it only while that voice is still
 * listed, on-device and of its language, so a stale, foreign or unreadable entry falls back to the
 * automatic choice.
 */
const STORAGE_KEY = 'v10r:read-aloud-voices';

/**
 * The choice that names a downloaded voice instead of one the browser lists, per language it speaks
 * (`#lib/read-aloud/provisioned-voice.ts`). Kept like any other choice; honoured only while that
 * voice is kept in this browser.
 */
export const PROVISIONED_CHOICES: Readonly<Partial<Record<string, string>>> = {
	de: 'provisioned:de_DE-thorsten_cc0-medium',
};

export type VoiceChoices = Partial<Record<string, string>>;

export function storedVoiceChoices(): VoiceChoices {
	try {
		const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
		return stored && typeof stored === 'object' ? stored : {};
	} catch {
		return {};
	}
}

/** Keeps `voiceURI` for `language`; an empty one returns it to automatic. Silent where storage is unavailable. */
export function storeVoiceChoice(language: string, voiceURI: string): void {
	keep({ ...storedVoiceChoices(), [language]: voiceURI || undefined });
}

export function forgetVoiceChoices(): void {
	keep({});
}

function keep(choices: VoiceChoices): void {
	try {
		localStorage.setItem(STORAGE_KEY, JSON.stringify(choices));
	} catch {}
}
