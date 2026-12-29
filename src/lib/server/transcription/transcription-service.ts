import { describeFailure, logRepeatedFailure } from '#lib/server/errors/index.ts';
import { TRANSCRIPTION_BOUNDS } from './bounds.ts';
import { readWhisperAnswer, type WhisperAccount, type WhisperRequest, whisperRequest } from './whisper-request.ts';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

export interface RecordingCounter {
	name: 'person-minute' | 'person-day' | 'site-day';
	key: string;
	limit: number;
	windowMs: number;
}

/** Charges all counters or none, and throws when it cannot tell. */
export interface RecordingLedger {
	charge(charge: {
		counters: readonly RecordingCounter[];
		weight: number;
		now: number;
	}): Promise<{ charged: true } | { charged: false; exhausted: string; resetAt: number }>;
	used(counters: readonly RecordingCounter[], now: number): Promise<number[]>;
}

export interface TranscriptionServiceOptions {
	account: WhisperAccount;
	/** Null when nothing shared can count, and then every recording is refused. */
	ledger: RecordingLedger | null;
	send: (request: WhisperRequest) => Promise<{ status: number; body: string }>;
	now?: () => number;
}

export type TranscriptionRefusal = 'too-fast' | 'person-limit' | 'site-limit' | 'not-counted' | 'failed';

export type TranscriptionOutcome =
	| { transcript: string }
	| { refused: TranscriptionRefusal; retryAfterSeconds?: number };

export interface TranscriptionService {
	transcribe(recording: { userId: string; samples: Uint8Array; language: string }): Promise<TranscriptionOutcome>;
}

const REFUSAL_OF: Record<string, TranscriptionRefusal> = {
	'person-minute': 'too-fast',
	'person-day': 'person-limit',
	'site-day': 'site-limit',
} satisfies Record<RecordingCounter['name'], TranscriptionRefusal>;

const SITE_DAY: RecordingCounter = {
	name: 'site-day',
	key: 'transcription:site:day',
	limit: TRANSCRIPTION_BOUNDS.sitePerDay,
	windowMs: DAY,
};

function countersFor(userId: string): RecordingCounter[] {
	return [
		{
			name: 'person-minute',
			key: `transcription:person:${userId}:minute`,
			limit: TRANSCRIPTION_BOUNDS.perPersonPerMinute,
			windowMs: MINUTE,
		},
		{
			name: 'person-day',
			key: `transcription:person:${userId}:day`,
			limit: TRANSCRIPTION_BOUNDS.perPersonPerDay,
			windowMs: DAY,
		},
		SITE_DAY,
	];
}

function report(channel: string, describe: () => string) {
	logRepeatedFailure(`transcription:${channel}`, () => `[transcription] ${describe()}`);
}

export function createTranscriptionService({
	account,
	ledger,
	send,
	now = Date.now,
}: TranscriptionServiceOptions): TranscriptionService {
	async function admit(userId: string): Promise<{ refused: TranscriptionRefusal; retryAfterSeconds?: number } | null> {
		if (!ledger) return { refused: 'not-counted' };
		const at = now();
		try {
			const verdict = await ledger.charge({ counters: countersFor(userId), weight: 1, now: at });
			if (verdict.charged) return null;
			return {
				refused: REFUSAL_OF[verdict.exhausted] ?? 'not-counted',
				retryAfterSeconds: Math.max(1, Math.ceil((verdict.resetAt - at) / 1000)),
			};
		} catch (err) {
			report('count', () => `recordings cannot be counted, refusing ${describeFailure(err)}`);
			return { refused: 'not-counted' };
		}
	}

	/** Cloudflare counts other uses of the account too, so its allowance can end before the site's own count. */
	async function closeSiteForToday(): Promise<void> {
		const at = now();
		try {
			const [used = 0] = (await ledger?.used([SITE_DAY], at)) ?? [];
			if (used < SITE_DAY.limit) await ledger?.charge({ counters: [SITE_DAY], weight: SITE_DAY.limit - used, now: at });
		} catch (err) {
			report('close', () => `the used-up day could not be recorded ${describeFailure(err)}`);
		}
	}

	return {
		async transcribe({ userId, samples, language }) {
			const refusal = await admit(userId);
			if (refusal) return refusal;
			let reply: { status: number; body: string };
			try {
				reply = await send(whisperRequest(account, samples, language));
			} catch (err) {
				report('send', () => `Workers AI did not answer ${describeFailure(err)}`);
				return { refused: 'failed' };
			}
			const answer = readWhisperAnswer(reply.status, reply.body);
			if ('transcript' in answer) {
				return { transcript: answer.transcript.slice(0, TRANSCRIPTION_BOUNDS.transcriptCharacters) };
			}
			report('answer', () => `Workers AI refused: status ${reply.status}, code ${answer.code ?? 'none'}`);
			if (answer.failure !== 'exhausted') return { refused: 'failed' };
			await closeSiteForToday();
			return { refused: 'site-limit' };
		},
	};
}
