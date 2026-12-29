import { MAX_RECORDING_BYTES } from '#lib/voice-input/recording-limits.ts';

/** Read from Cloudflare's own pages; sources and dates: README.md beside this file. */
export const WORKERS_AI_FREE = { neuronsPerDay: 10_000, neuronsPerAudioMinute: 46.63 } as const;

/** Every recording counts as its longest length, so no rounding on Cloudflare's side can outrun the count. */
export const TRANSCRIPTION_BOUNDS = {
	uploadBytes: MAX_RECORDING_BYTES,
	perPersonPerMinute: 4,
	perPersonPerDay: 20,
	sitePerDay: 100,
	countWaitMs: 2_000,
	answerWaitMs: 20_000,
	answerBytes: 256 * 1024,
	transcriptCharacters: 4_000,
} as const;
