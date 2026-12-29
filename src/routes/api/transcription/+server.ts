import { readBytesBounded } from '#lib/server/http/body.ts';
import { guardApiUser } from '#lib/server/http/guards.ts';
import { apiError, apiOk } from '#lib/server/http/response.ts';
import { configuredTranscription } from '#lib/server/http/transcription.ts';
import { TRANSCRIPTION_BOUNDS, type TranscriptionRefusal } from '#lib/server/transcription/index.ts';
import { isDictationLanguage } from '#lib/voice-input/dictation-language.ts';
import { RECORDING } from '#lib/voice-input/recording-limits.ts';
import type { RequestHandler } from './$types';

const REFUSALS: Record<TranscriptionRefusal, { status: number; code: string; message: string }> = {
	'too-fast': { status: 429, code: 'rate_limited', message: 'Too many recordings in the last minute.' },
	'person-limit': { status: 429, code: 'person_limit', message: 'The daily recordings of this account are used up.' },
	'site-limit': { status: 429, code: 'site_limit', message: 'The daily recordings of this site are used up.' },
	'not-counted': { status: 503, code: 'not_counted', message: 'Recordings cannot be counted, so none is accepted.' },
	failed: { status: 502, code: 'transcription_failed', message: 'The recording could not be transcribed.' },
};

export const POST: RequestHandler = async ({ locals, request, url }) => {
	const guard = guardApiUser(locals);
	if ('error' in guard) return guard.error;

	const service = configuredTranscription();
	if (!service) return apiError(503, 'not_configured', 'Transcription is not offered here.');

	const language = url.searchParams.get('language');
	if (!isDictationLanguage(language)) return apiError(400, 'invalid_language', 'Unknown language.');

	const samples = await readBytesBounded(request, TRANSCRIPTION_BOUNDS.uploadBytes);
	if (!samples) return apiError(413, 'recording_too_long', `At most ${RECORDING.maxSeconds} seconds.`);
	if (samples.byteLength === 0 || samples.byteLength % RECORDING.bytesPerSample !== 0) {
		return apiError(400, 'invalid_recording', 'Expected 16-bit samples.');
	}

	const outcome = await service.transcribe({ userId: guard.user.id, samples, language });
	if ('transcript' in outcome) return apiOk({ transcript: outcome.transcript });

	const { status, code, message } = REFUSALS[outcome.refused];
	const response = apiError(status, code, message);
	if (outcome.retryAfterSeconds) response.headers.set('Retry-After', String(outcome.retryAfterSeconds));
	return response;
};
