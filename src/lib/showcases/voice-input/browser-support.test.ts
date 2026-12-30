import { describe, expect, it } from 'vitest';
import { fakeRecognition } from '#lib/voice-input/fake-recognition.ts';
import type { VoiceInputPreference } from '#lib/voice-input/voice-input-preference.ts';
import { browserSupport } from './browser-support.ts';

type Browser = Parameters<typeof browserSupport>[0];

const recorder = { MediaRecorder: class {}, OfflineAudioContext: class {}, navigator: { mediaDevices: {} } };

async function supportOf(
	browser: object,
	{ offered = false, preference = {} }: { offered?: boolean; preference?: VoiceInputPreference } = {},
) {
	return browserSupport(browser as Browser, offered, 'de', preference);
}

describe('what a browser offers for voice input', () => {
	it('asks for every language, on the device and online, and starts nothing', async () => {
		const { Recognition, started, asked, installed } = fakeRecognition({ local: 'downloadable', remote: 'available' });
		const { languages, next } = await supportOf({ SpeechRecognition: Recognition });
		expect(languages.map(({ name }) => name)).toEqual(['English', 'Deutsch', 'Русский']);
		expect(languages[1].availability).toEqual({
			'on-device': 'downloadable',
			'browser-service': 'ready',
			'site-service': 'unavailable',
		});
		expect(next).toBe('ask');
		expect(asked).toHaveLength(6);
		expect([...started, ...installed]).toEqual([]);
	});

	it('says that dictation starts on the device where the language is there', async () => {
		const { Recognition } = fakeRecognition({ local: 'available' });
		expect((await supportOf({ SpeechRecognition: Recognition })).next).toBe('device');
	});

	it('says that an online way starts only after an earlier agreement', async () => {
		const { Recognition } = fakeRecognition({ remoteOnly: true });
		const browser = { webkitSpeechRecognition: Recognition };
		expect((await supportOf(browser)).next).toBe('ask');
		expect((await supportOf(browser, { preference: { path: 'browser-service' } })).next).toBe('agreed');
	});

	it('names the way through the site only where the site offers it and the browser records', async () => {
		const throughSite = async (browser: object, offered: boolean) =>
			(await supportOf(browser, { offered })).languages[0].availability['site-service'];
		expect(await throughSite(recorder, true)).toBe('ready');
		expect(await throughSite(recorder, false)).toBe('unavailable');
		expect(await throughSite({}, true)).toBe('unavailable');
	});

	it('says so where nothing is there', async () => {
		expect((await supportOf({})).next).toBe('none');
	});
});
