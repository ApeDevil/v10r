import { afterEach, describe, expect, it, vi } from 'vitest';
import { THORSTEN_CC0 } from '#lib/showcases/read-aloud/voice-manifest.ts';
import { forgetVoiceChoices, PROVISIONED_CHOICES, storedVoiceChoices, storeVoiceChoice } from './voice-choice';

function memoryStorage(initial: Record<string, string> = {}) {
	const items = new Map(Object.entries(initial));
	return {
		getItem: (key: string) => items.get(key) ?? null,
		setItem: (key: string, value: string) => void items.set(key, value),
	};
}

afterEach(() => vi.unstubAllGlobals());

describe('voice choices', () => {
	it('keeps a choice per language and returns a language to automatic', () => {
		vi.stubGlobal('localStorage', memoryStorage());
		storeVoiceChoice('de', 'voice-de');
		storeVoiceChoice('en', 'voice-en');
		expect(storedVoiceChoices()).toEqual({ de: 'voice-de', en: 'voice-en' });
		storeVoiceChoice('de', '');
		expect(storedVoiceChoices()).toEqual({ en: 'voice-en' });
		forgetVoiceChoices();
		expect(storedVoiceChoices()).toEqual({});
	});

	it('reads an unreadable entry, or no storage at all, as no choice', () => {
		vi.stubGlobal('localStorage', memoryStorage({ 'v10r:read-aloud-voices': '{not json' }));
		expect(storedVoiceChoices()).toEqual({});
		vi.stubGlobal('localStorage', memoryStorage({ 'v10r:read-aloud-voices': 'null' }));
		expect(storedVoiceChoices()).toEqual({});
		vi.stubGlobal('localStorage', undefined);
		expect(storedVoiceChoices()).toEqual({});
		expect(() => storeVoiceChoice('de', 'voice-de')).not.toThrow();
	});

	it('names the downloaded voice by its manifest id, for the language it speaks only', () => {
		expect(PROVISIONED_CHOICES).toEqual({ [THORSTEN_CC0.language]: `provisioned:${THORSTEN_CC0.id}` });
	});
});
