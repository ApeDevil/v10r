import { afterEach, describe, expect, it, vi } from 'vitest';
import { claimAudio } from '#lib/audio-activity.ts';
import { MAX_RECORDING_BYTES, RECORDING } from './recording-limits.ts';
import { type RecordingBrowser, siteServicePath } from './site-service.ts';
import { createVoiceInput, type VoiceInputState } from './voice-input.ts';
import type { VoiceInputPreference } from './voice-input-preference.ts';

const settled = async () => {
	for (let i = 0; i < 20; i++) await Promise.resolve();
	await new Promise((resolve) => setImmediate(resolve));
};
const spoken = (seconds = 1) => new Float32Array(RECORDING.sampleRate * seconds).fill(0.5);
const answering = (body: unknown) => async () => Response.json(body);

function setUp({
	offered = true,
	preference = { path: 'site-service' } as VoiceInputPreference,
	levels = spoken(),
	send = answering({ data: { transcript: 'Hello there.' } }) as (
		address: string,
		init: RequestInit,
	) => Promise<Response>,
	getUserMedia = undefined as undefined | (() => Promise<MediaStream>),
} = {}) {
	const tracks: Array<{ stopped: boolean }> = [];
	const recorders: Array<{ state: string }> = [];
	const microphone = () => {
		const track = { stopped: false };
		tracks.push(track);
		return {
			getTracks: () => [
				{
					stop: () => {
						track.stopped = true;
					},
				},
			],
		} as unknown as MediaStream;
	};
	const asked = vi.fn(getUserMedia ?? (async () => microphone()));
	class Recorder {
		state = 'inactive';
		ondataavailable?: (event: { data: Blob }) => void;
		onstop?: () => void;
		constructor() {
			recorders.push(this);
		}
		start() {
			this.state = 'recording';
		}
		stop() {
			this.state = 'inactive';
			this.ondataavailable?.({ data: new Blob(['sound']) });
			this.onstop?.();
		}
	}
	class Decoder {
		async decodeAudioData() {
			return { getChannelData: () => levels };
		}
	}
	const sent = vi.fn(send);
	const states: VoiceInputState[] = [];
	const heard: string[] = [];
	const voice = createVoiceInput({
		paths: [
			siteServicePath({
				offered: () => offered,
				send: sent,
				browser: {
					MediaRecorder: Recorder,
					OfflineAudioContext: Decoder,
					navigator: { mediaDevices: { getUserMedia: asked } },
				} as unknown as RecordingBrowser,
			}),
		],
		pageLanguage: 'en',
		preference: { read: () => preference, write: () => {} },
		claimAudio,
		onstate: (state) => states.push(state),
		ontranscript: (transcript) => heard.push(transcript),
	});
	return { voice, asked, sent, states, heard, tracks, recorders, microphone, last: () => states.at(-1) };
}

afterEach(() => vi.useRealTimers());

describe('the path through this site', () => {
	it('is not offered until the site offers it, and then waits for an agreement', async () => {
		const absent = setUp({ offered: false, preference: {} });
		await absent.voice.press();
		expect(absent.last()).toMatchObject({ phase: 'offering', offers: [{ availability: 'unavailable' }] });

		const { voice, asked, last } = setUp({ preference: {} });
		await voice.press();
		expect(last()).toMatchObject({ phase: 'offering', offers: [{ availability: 'ready' }] });
		expect(asked).not.toHaveBeenCalled();
		await voice.choosePath('site-service');
		expect(asked).toHaveBeenCalledTimes(1);
	});

	it('sends the stopped recording as 16-bit samples and hands over the text', async () => {
		const { voice, sent, heard, tracks, last } = setUp();
		await voice.press();
		await settled();
		expect(last()?.phase).toBe('listening');
		expect(sent).not.toHaveBeenCalled();
		voice.finish();
		expect(last()?.phase).toBe('finishing');
		await settled();
		expect(tracks).toEqual([{ stopped: true }]);
		const [address, init] = sent.mock.calls[0];
		expect(address).toBe('/api/transcription?language=en-US');
		expect((init.body as Int16Array).byteLength).toBe(RECORDING.sampleRate * RECORDING.bytesPerSample);
		expect((init.body as Int16Array)[0]).toBe(16_383);
		expect(heard).toEqual(['Hello there.']);
		expect(last()).toEqual({ phase: 'idle' });
	});

	it('closes the microphone by itself after a minute and never sends more than that', async () => {
		vi.useFakeTimers();
		const { voice, sent, tracks, states } = setUp({ levels: spoken(RECORDING.maxSeconds + 1) });
		await voice.press();
		await vi.advanceTimersByTimeAsync(RECORDING.maxSeconds * 1000 - 1);
		expect(tracks).toEqual([{ stopped: false }]);
		await vi.advanceTimersByTimeAsync(1);
		expect(tracks).toEqual([{ stopped: true }]);
		vi.useRealTimers();
		await settled();
		expect(states.map(({ phase }) => phase)).toContain('finishing');
		expect((sent.mock.calls[0][1].body as Int16Array).byteLength).toBe(MAX_RECORDING_BYTES);
	});

	it('sends nothing when nothing was said', async () => {
		const { voice, sent, last } = setUp({ levels: new Float32Array(1000).fill(0.001) });
		await voice.press();
		await settled();
		voice.finish();
		await settled();
		expect(sent).not.toHaveBeenCalled();
		expect(last()).toEqual({ phase: 'failed', failure: 'no-speech' });
	});

	it.each([
		['NotAllowedError', 'permission-denied'],
		['NotFoundError', 'no-microphone'],
		['Other', 'unknown'],
	])('explains a microphone that ends with %s', async (name, failure) => {
		const { voice, last } = setUp({
			getUserMedia: () => Promise.reject(Object.assign(new Error(), { name })),
		});
		await voice.press();
		await settled();
		expect(last()).toEqual({ phase: 'failed', failure });
	});

	it.each([
		['unauthorized', 'signed-out'],
		['rate_limited', 'too-fast'],
		['person_limit', 'person-limit'],
		['site_limit', 'site-limit'],
		['not_counted', 'service-closed'],
		['not_configured', 'service-closed'],
		['transcription_failed', 'service-closed'],
	])('explains the refusal %s and sends the recording once', async (code, failure) => {
		const { voice, sent, heard, last } = setUp({ send: answering({ error: { code } }) });
		await voice.press();
		await settled();
		voice.finish();
		await settled();
		expect(last()).toEqual({ phase: 'failed', failure });
		expect(sent).toHaveBeenCalledTimes(1);
		expect(heard).toEqual([]);
	});

	it('takes an abandoned upload back and ignores its answer', async () => {
		let answer = (_: Response) => {};
		const { voice, sent, heard, last } = setUp({
			send: () =>
				new Promise((resolve) => {
					answer = resolve;
				}),
		});
		await voice.press();
		await settled();
		voice.finish();
		await settled();
		voice.cancel();
		expect(sent.mock.calls[0][1].signal?.aborted).toBe(true);
		answer(Response.json({ data: { transcript: 'too late' } }));
		await settled();
		expect(heard).toEqual([]);
		expect(last()).toEqual({ phase: 'idle' });
	});

	it('abandons a recording without sending it', async () => {
		const { voice, sent, tracks } = setUp();
		await voice.press();
		await settled();
		voice.cancel();
		await settled();
		expect(tracks).toEqual([{ stopped: true }]);
		expect(sent).not.toHaveBeenCalled();
	});

	it.each(['finish', 'cancel'] as const)('records nothing after %s while the browser still asks', async (way) => {
		let allow = (_: MediaStream) => {};
		const { voice, sent, tracks, recorders, microphone, last } = setUp({
			getUserMedia: () =>
				new Promise((resolve) => {
					allow = resolve;
				}),
		});
		await voice.press();
		voice[way]();
		expect(last()).toEqual({ phase: 'idle' });
		allow(microphone());
		await settled();
		expect(tracks).toEqual([{ stopped: true }]);
		expect(recorders).toEqual([]);
		expect(sent).not.toHaveBeenCalled();
	});
});
