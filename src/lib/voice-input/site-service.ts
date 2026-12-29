import { MAX_RECORDING_SAMPLES, RECORDING } from './recording-limits.ts';
import type { TranscriptionEvents, TranscriptionFailure, TranscriptionPath } from './transcription-path.ts';

const UPLOAD_WAIT_MS = 40_000;
/** Below this the loudest sample is the noise of a quiet room, and sending it would spend a recording on nothing. */
const SILENCE_PEAK = 0.01;

export interface RecordingBrowser {
	MediaRecorder?: typeof MediaRecorder;
	OfflineAudioContext?: typeof OfflineAudioContext;
	navigator?: { mediaDevices?: Pick<MediaDevices, 'getUserMedia'> };
}

export interface SiteServiceOptions {
	offered: () => boolean;
	send: (address: string, init: RequestInit) => Promise<Response>;
	browser: RecordingBrowser;
}

const MICROPHONE_FAILURES: Partial<Record<string, TranscriptionFailure>> = {
	NotAllowedError: 'permission-denied',
	NotFoundError: 'no-microphone',
	NotReadableError: 'no-microphone',
};

const REFUSALS: Partial<Record<string, TranscriptionFailure>> = {
	unauthorized: 'signed-out',
	rate_limited: 'too-fast',
	person_limit: 'person-limit',
	site_limit: 'site-limit',
};

/** A recording made here, turned into text by this site's own endpoint, which passes it to Cloudflare. */
export function siteServicePath({ offered, send, browser }: SiteServiceOptions): TranscriptionPath {
	const { MediaRecorder: Recorder, OfflineAudioContext: Decoder } = browser;
	const devices = browser.navigator?.mediaDevices;

	return {
		id: 'site-service',
		audioLeavesDevice: true,
		finishWaitMs: UPLOAD_WAIT_MS + 5_000,
		availability: async () => (offered() && Recorder && Decoder && devices ? 'ready' : 'unavailable'),
		start(language, events) {
			if (!Recorder || !Decoder || !devices) throw new Error('This browser cannot record.');
			const abandoned = new AbortController();
			const abandonedOrLate = new AbortController();
			let recording = false;
			let stop = () => {};
			const stopped = new Promise<void>((resolve) => {
				stop = resolve;
			});
			const quiet: TranscriptionEvents = {
				heard: (transcript) => abandoned.signal.aborted || events.heard(transcript),
				recorded: () => abandoned.signal.aborted || events.recorded(),
				ended: (failure) => abandoned.signal.aborted || events.ended(failure),
			};

			async function dictate(): Promise<TranscriptionFailure | undefined> {
				let microphone: MediaStream;
				try {
					microphone = await (devices as MediaDevices).getUserMedia({ audio: { channelCount: 1 } });
				} catch (err) {
					return MICROPHONE_FAILURES[(err as Error)?.name] ?? 'unknown';
				}
				if (abandoned.signal.aborted) {
					closeMicrophone(microphone);
					return;
				}
				recording = true;
				const sound = await record(microphone, Recorder as typeof MediaRecorder, stopped);
				quiet.recorded();
				const samples = await samplesOf(sound, Decoder as typeof OfflineAudioContext);
				if (abandoned.signal.aborted) return;
				if (!samples) return 'no-speech';
				return upload(samples);
			}

			async function upload(samples: Int16Array<ArrayBuffer>): Promise<TranscriptionFailure | undefined> {
				let answer: { data?: { transcript?: string }; error?: { code?: string } };
				const limit = setTimeout(() => abandonedOrLate.abort(), UPLOAD_WAIT_MS);
				try {
					const response = await send(`/api/transcription?language=${encodeURIComponent(language)}`, {
						method: 'POST',
						headers: { 'Content-Type': 'application/octet-stream' },
						body: samples,
						signal: abandonedOrLate.signal,
					});
					answer = await response.json();
				} catch {
					return 'service-closed';
				} finally {
					clearTimeout(limit);
				}
				const transcript = answer.data?.transcript;
				if (transcript === undefined) return REFUSALS[answer.error?.code ?? ''] ?? 'service-closed';
				if (!transcript) return 'no-speech';
				quiet.heard(transcript);
			}

			const abandon = () => {
				abandoned.abort();
				abandonedOrLate.abort();
				stop();
			};

			dictate().then(quiet.ended, () => quiet.ended('unknown'));
			return {
				finish: () => {
					if (recording) return stop();
					abandon();
					events.ended();
				},
				abandon,
			};
		},
	};
}

function closeMicrophone(microphone: MediaStream) {
	for (const track of microphone.getTracks()) track.stop();
}

async function record(microphone: MediaStream, Recorder: typeof MediaRecorder, stopped: Promise<void>): Promise<Blob> {
	const parts: Blob[] = [];
	let limit: ReturnType<typeof setTimeout> | undefined;
	try {
		const recorder = new Recorder(microphone);
		await new Promise<void>((resolve, reject) => {
			recorder.ondataavailable = ({ data }) => parts.push(data);
			recorder.onstop = () => resolve();
			recorder.onerror = () => reject(new Error('The recording failed.'));
			recorder.start();
			const close = () => {
				if (recorder.state !== 'inactive') recorder.stop();
			};
			limit = setTimeout(close, RECORDING.maxSeconds * 1000);
			void stopped.then(close);
		});
	} finally {
		clearTimeout(limit);
		closeMicrophone(microphone);
	}
	return new Blob(parts);
}

/** Null when nothing was said. Decoding in a context of this rate also resamples to it. */
async function samplesOf(
	recording: Blob,
	Decoder: typeof OfflineAudioContext,
): Promise<Int16Array<ArrayBuffer> | null> {
	if (recording.size === 0) return null;
	const decoded = await new Decoder(1, 1, RECORDING.sampleRate).decodeAudioData(await recording.arrayBuffer());
	const heard = decoded.getChannelData(0).subarray(0, MAX_RECORDING_SAMPLES);
	const samples = new Int16Array(heard.length);
	let peak = 0;
	heard.forEach((level, index) => {
		peak = Math.max(peak, Math.abs(level));
		samples[index] = Math.max(-1, Math.min(1, level)) * 0x7fff;
	});
	return peak < SILENCE_PEAK ? null : samples;
}
