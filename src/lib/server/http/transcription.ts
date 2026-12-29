import {
	createTranscriptionService,
	type RecordingLedger,
	TRANSCRIPTION_BOUNDS,
	type TranscriptionService,
	type WhisperRequest,
} from '#lib/server/transcription/index.ts';
import {
	TRANSCRIPTION_CLOUDFLARE_ACCOUNT_ID,
	TRANSCRIPTION_CLOUDFLARE_PLAN,
	TRANSCRIPTION_CLOUDFLARE_TOKEN,
} from '$app/env/private';
import { defaultAllowanceLedger } from './allowance-ledger.ts';
import { readTextBounded } from './body.ts';
import { startDeadline } from './deadline.ts';

const ACCOUNT_ID = /^[0-9a-f]{32}$/;

export interface TranscriptionSettings {
	accountId: string | undefined;
	token: string | undefined;
	plan: string | undefined;
}

const SETTINGS: TranscriptionSettings = {
	accountId: TRANSCRIPTION_CLOUDFLARE_ACCOUNT_ID,
	token: TRANSCRIPTION_CLOUDFLARE_TOKEN,
	plan: TRANSCRIPTION_CLOUDFLARE_PLAN,
};

/** Only an account its owner declares to be on Workers Free is used: past its allowance it refuses, a paid one bills. */
export function transcriptionAccount({ accountId, token, plan }: TranscriptionSettings) {
	return plan === 'workers-free' && token && accountId && ACCOUNT_ID.test(accountId) ? { accountId, token } : null;
}

export function transcriptionOffered(settings: TranscriptionSettings = SETTINGS): boolean {
	return transcriptionAccount(settings) !== null;
}

async function sendToWorkersAi({ address, headers, body }: WhisperRequest) {
	const response = await fetch(address, {
		method: 'POST',
		headers,
		body,
		redirect: 'error',
		signal: AbortSignal.timeout(TRANSCRIPTION_BOUNDS.answerWaitMs),
	});
	const answer = await readTextBounded(response, TRANSCRIPTION_BOUNDS.answerBytes);
	return { status: response.status, body: answer.ok ? answer.value : '' };
}

function ledgerInTime(): RecordingLedger | null {
	const ledger = defaultAllowanceLedger();
	if (!ledger) return null;
	const inTime = <T>(work: () => Promise<T>) => startDeadline(TRANSCRIPTION_BOUNDS.countWaitMs).run(work);
	return {
		charge: (charge) => inTime(() => ledger.charge(charge)),
		used: (counters, now) => inTime(() => ledger.used(counters, now)),
	};
}

export function configuredTranscription(
	settings: TranscriptionSettings = SETTINGS,
	ledger: RecordingLedger | null = ledgerInTime(),
): TranscriptionService | null {
	const account = transcriptionAccount(settings);
	return account && createTranscriptionService({ account, ledger, send: sendToWorkersAi });
}
