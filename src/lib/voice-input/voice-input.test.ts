import { afterEach, describe, expect, it, vi } from 'vitest';
import { claimAudio } from '#lib/audio-activity.ts';
import { browserTranscriptionPaths } from './browser-recognition.ts';
import { fakeRecognition } from './fake-recognition.ts';
import { AVAILABILITY_WAIT_MS } from './path-choice.ts';
import { createVoiceInput, FINISH_WAIT_MS, type VoiceInputState } from './voice-input.ts';
import type { VoiceInputPreference } from './voice-input-preference.ts';

function setUp(
	options: Parameters<typeof fakeRecognition>[0],
	{ preference = {}, pageLanguage = 'en' }: { preference?: VoiceInputPreference; pageLanguage?: string } = {},
) {
	const browser = fakeRecognition(options);
	const states: VoiceInputState[] = [];
	const heard: string[] = [];
	const kept: VoiceInputPreference[] = [];
	const voice = createVoiceInput({
		paths: browserTranscriptionPaths({ SpeechRecognition: browser.Recognition }),
		pageLanguage,
		preference: { read: () => preference, write: (next) => kept.push(next) },
		claimAudio,
		onstate: (state) => states.push(state),
		ontranscript: (transcript) => heard.push(transcript),
	});
	const offered = () => {
		const last = states.at(-1);
		if (last?.phase !== 'offering') throw new Error(`Expected an offer, found ${last?.phase}`);
		return Object.fromEntries(last.offers.map(({ path, availability }) => [path.id, availability]));
	};
	return { ...browser, voice, states, heard, kept, offered, phase: () => states.at(-1)?.phase };
}

afterEach(() => vi.useRealTimers());

describe('path choice', () => {
	it('starts on the device without asking once the language is there', async () => {
		const { voice, started, phase } = setUp({ local: 'available' });
		await voice.press();
		expect(phase()).toBe('listening');
		expect(started).toHaveLength(1);
		expect(started[0]).toMatchObject({ processLocally: true, lang: 'en-US', continuous: true });
	});

	it('offers the language download and starts nothing by itself afterwards', async () => {
		const { voice, started, installed, offered } = setUp({ local: 'downloadable' });
		await voice.press();
		expect(offered()).toEqual({ 'on-device': 'downloadable', 'browser-service': 'ready' });
		expect(installed).toEqual([]);
		await voice.choosePath('on-device');
		expect(installed).toEqual([{ langs: ['en-US'], processLocally: true }]);
		expect(offered()['on-device']).toBe('ready');
		expect(started).toEqual([]);
		await voice.choosePath('on-device');
		expect(started[0].processLocally).toBe(true);
	});

	it('returns to the offer when the download fails, without using the online service', async () => {
		const { voice, started, states } = setUp({ local: 'downloadable', install: () => Promise.reject(new Error()) });
		await voice.press();
		await voice.choosePath('on-device');
		expect(states.at(-1)).toMatchObject({ phase: 'offering', downloadFailed: true });
		expect(started).toEqual([]);
	});

	it.each([
		['a browser that names its paths', { local: 'unavailable' }],
		['a browser that has only its online service', { remoteOnly: true }],
	])('asks before the online service in %s, then remembers the agreement', async (_browser, options) => {
		const { voice, started, kept, offered, phase } = setUp(options);
		await voice.press();
		expect(offered()).toEqual({ 'on-device': 'unavailable', 'browser-service': 'ready' });
		expect(started).toEqual([]);
		await voice.choosePath('browser-service');
		expect(phase()).toBe('listening');
		expect(started[0].processLocally).not.toBe(true);
		expect(kept.at(-1)).toMatchObject({ path: 'browser-service' });
	});

	it('goes straight to the online service for a person who agreed earlier, until they withdraw', async () => {
		const { voice, started, kept, phase } = setUp(
			{ local: 'unavailable' },
			{ preference: { path: 'browser-service' } },
		);
		await voice.press();
		expect(started).toHaveLength(1);
		await voice.withdrawPath();
		expect(started[0].calls).toContain('abort');
		expect(kept.at(-1)?.path).toBeUndefined();
		voice.cancel();
		await voice.press();
		expect(phase()).toBe('offering');
		expect(started).toHaveLength(1);
	});

	it('starts nothing and keeps nothing when the person refuses', async () => {
		const { voice, started, kept, phase } = setUp({ local: 'unavailable' });
		await voice.press();
		voice.cancel();
		expect(phase()).toBe('idle');
		expect(started).toEqual([]);
		expect(kept).toEqual([]);
		await voice.press();
		expect(phase()).toBe('offering');
	});

	it('never starts another path after recognition on the device failed', async () => {
		const { voice, started, states } = setUp({ local: 'available', remote: 'available' });
		await voice.press();
		started[0].fail('service-not-allowed');
		expect(states.at(-1)).toEqual({ phase: 'failed', failure: 'unavailable' });
		expect(started).toHaveLength(1);
	});

	it('offers no path where the browser has none', async () => {
		const { voice, offered } = setUp({ local: 'unavailable', remote: 'unavailable' });
		await voice.press();
		expect(offered()).toEqual({ 'on-device': 'unavailable', 'browser-service': 'unavailable' });
	});

	it('counts a path whose availability never answers as unavailable', async () => {
		vi.useFakeTimers();
		const states: VoiceInputState[] = [];
		const voice = createVoiceInput({
			paths: [
				{
					id: 'on-device',
					audioLeavesDevice: false,
					availability: () => new Promise(() => {}),
					start: () => {
						throw new Error('never');
					},
				},
			],
			pageLanguage: 'en',
			preference: { read: () => ({}), write: () => {} },
			claimAudio,
			onstate: (state) => states.push(state),
			ontranscript: () => {},
		});
		const pressed = voice.press();
		await vi.advanceTimersByTimeAsync(AVAILABILITY_WAIT_MS);
		await pressed;
		expect(states.at(-1)).toMatchObject({ phase: 'offering', offers: [{ availability: 'unavailable' }] });
	});
});

describe('language', () => {
	it.each([
		['de', 'de-DE'],
		['ru', 'ru-RU'],
		['fr', 'en-US'],
	])('follows a page in %s with %s', async (pageLanguage, tag) => {
		const { voice, asked } = setUp({ local: 'available' }, { pageLanguage });
		await voice.press();
		expect(asked.every(({ langs }) => langs[0] === tag)).toBe(true);
	});

	it('checks again for the language the person picks and remembers it', async () => {
		const { voice, asked, kept, phase } = setUp({ local: 'downloadable' });
		await voice.press();
		await voice.chooseLanguage('ru-RU');
		expect(phase()).toBe('offering');
		expect(asked.at(-1)?.langs).toEqual(['ru-RU']);
		expect(kept.at(-1)).toMatchObject({ language: 'ru-RU' });
	});
});

describe('a running dictation', () => {
	it('reports everything heard so far and keeps the last words after a stop', async () => {
		const { voice, started, heard, phase } = setUp({ local: 'available' });
		await voice.press();
		started[0].hear('hello', ' there ');
		await voice.press();
		expect(phase()).toBe('finishing');
		expect(started[0].calls).toEqual(['start', 'stop']);
		started[0].hear('hello', 'there friend');
		started[0].end();
		expect(heard).toEqual(['hello there', 'hello there friend']);
		expect(phase()).toBe('idle');
	});

	it('ends by itself when the browser never confirms a stop', async () => {
		vi.useFakeTimers();
		const { voice, started, phase } = setUp({ local: 'available' });
		await voice.press();
		voice.finish();
		vi.advanceTimersByTime(FINISH_WAIT_MS);
		expect(phase()).toBe('idle');
		expect(started[0].calls).toContain('abort');
	});

	it('reports nothing after it was cancelled', async () => {
		const { voice, started, heard } = setUp({ local: 'available' });
		await voice.press();
		voice.cancel();
		started[0].hear('late');
		expect(heard).toEqual([]);
	});

	it.each([
		['not-allowed', 'permission-denied'],
		['audio-capture', 'no-microphone'],
		['no-speech', 'no-speech'],
		['network', 'connection'],
		['something-new', 'unknown'],
	])('explains the browser error %s as %s', async (error, failure) => {
		const { voice, started, states } = setUp({ local: 'available' });
		await voice.press();
		started[0].fail(error);
		expect(states.at(-1)).toEqual({ phase: 'failed', failure });
	});

	it('stops a running reading, and a reading that starts stops it', async () => {
		const stopReading = vi.fn();
		claimAudio(stopReading);
		const { voice, started, phase } = setUp({ local: 'available' });
		await voice.press();
		expect(stopReading).toHaveBeenCalledOnce();
		claimAudio(stopReading);
		expect(started[0].calls).toContain('abort');
		expect(phase()).toBe('idle');
	});

	it('leaves a running reading alone while it only offers', async () => {
		const stopReading = vi.fn();
		claimAudio(stopReading);
		await setUp({ local: 'downloadable' }).voice.press();
		expect(stopReading).not.toHaveBeenCalled();
	});
});

describe('browserTranscriptionPaths', () => {
	it('offers nothing in an app on the iOS Home Screen', async () => {
		const { Recognition } = fakeRecognition({ remoteOnly: true });
		const paths = browserTranscriptionPaths({ webkitSpeechRecognition: Recognition, navigator: { standalone: true } });
		expect(await Promise.all(paths.map((path) => path.availability('en-US')))).toEqual(['unavailable', 'unavailable']);
	});
});
