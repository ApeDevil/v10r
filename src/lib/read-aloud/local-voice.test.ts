import { describe, expect, it } from 'vitest';
import { localVoiceFor, type VoiceCandidate } from './local-voice';

type Voice = VoiceCandidate & { name: string };
const voice = (name: string, lang: string, localService: boolean, isDefault = false): Voice => ({
	name,
	lang,
	localService,
	default: isDefault,
});

describe('localVoiceFor', () => {
	const voices = [
		voice('Cloud English', 'en-US', false, true),
		voice('Device English GB', 'en-GB', true),
		voice('Device English US', 'en-US', true),
		voice('Device German', 'de_DE', true),
		voice('Cloud Russian', 'ru-RU', false),
	];

	it('chooses only voices the device reports as on-device', () => {
		expect(localVoiceFor(voices, 'en-US')?.name).toBe('Device English US');
		expect(localVoiceFor(voices, 'ru')).toBeNull();
		expect(localVoiceFor([voice('Cloud only', 'en-US', false, true)], 'en')).toBeNull();
	});

	it('prefers the exact tag, then the language alone, then the default among equals', () => {
		expect(localVoiceFor(voices, 'en-GB')?.name).toBe('Device English GB');
		expect(localVoiceFor(voices, 'en')?.name).toBe('Device English GB');
		expect(localVoiceFor(voices, 'de')?.name).toBe('Device German');
		expect(localVoiceFor(voices, 'DE-de')?.name).toBe('Device German');
		const withDefault = [...voices, voice('Device English default', 'en-AU', true, true)];
		expect(localVoiceFor(withDefault, 'en')?.name).toBe('Device English default');
		expect(localVoiceFor(withDefault, 'en-US')?.name).toBe('Device English US');
	});

	it('finds nothing when the browser lists no voices', () => {
		expect(localVoiceFor([], 'en')).toBeNull();
	});
});
