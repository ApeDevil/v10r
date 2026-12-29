import { inspect } from 'node:util';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { memoryAllowanceLedger } from '#lib/server/http/allowance-ledger.ts';
import { createTranscriptionService, type RecordingLedger, TRANSCRIPTION_BOUNDS } from './index.ts';
import { readWhisperAnswer, whisperRequest } from './whisper-request.ts';

const ACCOUNT = { accountId: 'account-1', token: 'token-kept-secret' };
const SAMPLES = new Uint8Array([1, 2, 3, 4]);
const EXHAUSTED = {
	status: 429,
	body: JSON.stringify({
		success: false,
		errors: [{ code: 3036, message: 'You have used up your daily allocation.' }],
	}),
};

let logged: string[];
beforeEach(() => {
	logged = [];
	for (const level of ['error', 'warn', 'info', 'log'] as const)
		vi.spyOn(console, level).mockImplementation((...parts) => {
			logged.push(parts.map((part) => (typeof part === 'string' ? part : inspect(part, { depth: null }))).join(' '));
		});
});
afterEach(() => vi.restoreAllMocks());

function serviceAnswering(
	answer: () => Promise<{ status: number; body: string }>,
	ledger: RecordingLedger | null = memoryAllowanceLedger(),
) {
	const send = vi.fn(answer);
	const service = createTranscriptionService({ account: ACCOUNT, ledger, send });
	const record = (userId = 'ada') => service.transcribe({ userId, samples: SAMPLES, language: 'de-DE' });
	return { send, record };
}

describe('a recording that cannot be counted', () => {
	it.each<[string, RecordingLedger | null]>([
		['without a shared counter', null],
		[
			'when the counter fails',
			{ charge: () => Promise.reject(new Error('down')), used: () => Promise.reject(new Error('down')) },
		],
	])('is refused %s, and Cloudflare is not asked', async (_case, ledger) => {
		const { send, record } = serviceAnswering(async () => ({ status: 200, body: '{}' }), ledger);
		expect(await record()).toEqual({ refused: 'not-counted' });
		expect(send).not.toHaveBeenCalled();
	});
});

describe('an answer of Workers AI', () => {
	it('closes the site for the day when the allowance is used up, without asking again', async () => {
		const { send, record } = serviceAnswering(async () => EXHAUSTED);
		expect(await record('ada')).toEqual({ refused: 'site-limit' });
		expect(await record('grace')).toMatchObject({ refused: 'site-limit' });
		expect(send).toHaveBeenCalledTimes(1);
	});

	it.each([
		['an error', async () => ({ status: 500, body: '<html>' })],
		['no capacity', async () => ({ status: 429, body: JSON.stringify({ errors: [{ code: 3040 }] }) })],
		['no answer', () => Promise.reject(new Error('timeout'))],
	])('is not asked for twice after %s', async (_case, answer) => {
		const { send, record } = serviceAnswering(answer);
		expect(await record()).toEqual({ refused: 'failed' });
		expect(send).toHaveBeenCalledTimes(1);
	});

	it('is cut at the longest transcript', async () => {
		const text = 'a'.repeat(TRANSCRIPTION_BOUNDS.transcriptCharacters + 1);
		const { record } = serviceAnswering(async () => ({ status: 200, body: JSON.stringify({ result: { text } }) }));
		expect(await record()).toEqual({ transcript: 'a'.repeat(TRANSCRIPTION_BOUNDS.transcriptCharacters) });
	});

	it('leaves no audio, transcript or token in the logs', async () => {
		const heard = 'words said in private';
		await serviceAnswering(async () => ({ status: 200, body: JSON.stringify({ result: { text: heard } }) })).record();
		await serviceAnswering(async () => ({ status: 500, body: JSON.stringify({ result: { text: heard } }) })).record();
		await serviceAnswering(() => Promise.reject(new Error('refused'))).record();
		const { headers, body } = whisperRequest(ACCOUNT, SAMPLES, 'de-DE');
		const written = logged.join('\n');
		for (const secret of [heard, ACCOUNT.token, headers.Authorization, JSON.parse(body).audio])
			expect(written).not.toContain(secret);
	});
});

describe('whisperRequest', () => {
	it('sends the samples as a mono 16 kHz WAV file to the one model', () => {
		const { address, headers, body } = whisperRequest(ACCOUNT, SAMPLES, 'de-DE');
		expect(address).toBe(
			'https://api.cloudflare.com/client/v4/accounts/account-1/ai/run/@cf/openai/whisper-large-v3-turbo',
		);
		expect(headers.Authorization).toBe('Bearer token-kept-secret');
		const { audio, ...rest } = JSON.parse(body);
		expect(rest).toEqual({ task: 'transcribe', language: 'de', vad_filter: true });
		const wav = Buffer.from(audio, 'base64');
		expect(wav.toString('latin1', 0, 4) + wav.toString('latin1', 8, 16)).toBe('RIFFWAVEfmt ');
		expect([wav.readUInt32LE(4), wav.readUInt16LE(22), wav.readUInt32LE(24), wav.readUInt32LE(28)]).toEqual([
			40, 1, 16_000, 32_000,
		]);
		expect([wav.readUInt16LE(34), wav.readUInt32LE(40)]).toEqual([16, 4]);
		expect([...wav.subarray(44)]).toEqual([...SAMPLES]);
	});
});

describe('readWhisperAnswer', () => {
	it('keeps silence apart from failure', () => {
		expect(readWhisperAnswer(200, JSON.stringify({ result: { text: ' ' } }))).toEqual({ transcript: '' });
		expect(readWhisperAnswer(200, '{}')).toEqual({ failure: 'failed', code: null });
		expect(readWhisperAnswer(403, JSON.stringify({ errors: [{ code: 5035 }] }))).toEqual({
			failure: 'failed',
			code: 5035,
		});
	});
});
