import { afterEach, describe, expect, it, vi } from 'vitest';
import { storedVoiceInputPreference, storeVoiceInputPreference } from './voice-input-preference.ts';

function browserStorage(initial?: string) {
	let kept = initial ?? null;
	vi.stubGlobal('localStorage', {
		getItem: () => kept,
		setItem: (_key: string, value: string) => {
			kept = value;
		},
	});
}

afterEach(() => vi.unstubAllGlobals());

describe('the stored voice input preference', () => {
	it('returns what was kept', () => {
		browserStorage();
		storeVoiceInputPreference({ path: 'browser-service', language: 'de-DE' });
		expect(storedVoiceInputPreference()).toEqual({ path: 'browser-service', language: 'de-DE' });
	});

	it.each([
		'null',
		'{',
		'"browser-service"',
		'{"path":"elsewhere","language":"xx"}',
	])('reads no agreement out of %s', (stored) => {
		browserStorage(stored);
		expect(storedVoiceInputPreference().path).toBeUndefined();
		expect(storedVoiceInputPreference().language).toBeUndefined();
	});

	it('works without storage', () => {
		vi.stubGlobal('localStorage', undefined);
		expect(() => storeVoiceInputPreference({ path: 'on-device' })).not.toThrow();
		expect(storedVoiceInputPreference()).toEqual({});
	});
});
