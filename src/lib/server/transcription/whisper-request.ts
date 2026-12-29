import { RECORDING } from '#lib/voice-input/recording-limits.ts';

export const WHISPER_MODEL = '@cf/openai/whisper-large-v3-turbo';
const WAV_HEADER_BYTES = 44;
const PCM_FORMAT = 1;
const DAILY_ALLOCATION_USED = 3036;

export interface WhisperAccount {
	accountId: string;
	token: string;
}

export interface WhisperRequest {
	address: string;
	headers: Record<string, string>;
	body: string;
}

export type WhisperAnswer = { transcript: string } | { failure: 'exhausted' | 'failed'; code: number | null };

function wavOf(samples: Uint8Array): Buffer {
	const byteRate = RECORDING.sampleRate * RECORDING.bytesPerSample;
	const header = Buffer.alloc(WAV_HEADER_BYTES);
	header.write('RIFF', 0, 'latin1');
	header.writeUInt32LE(WAV_HEADER_BYTES - 8 + samples.byteLength, 4);
	header.write('WAVEfmt ', 8, 'latin1');
	header.writeUInt32LE(16, 16);
	header.writeUInt16LE(PCM_FORMAT, 20);
	header.writeUInt16LE(1, 22);
	header.writeUInt32LE(RECORDING.sampleRate, 24);
	header.writeUInt32LE(byteRate, 28);
	header.writeUInt16LE(RECORDING.bytesPerSample, 32);
	header.writeUInt16LE(RECORDING.bytesPerSample * 8, 34);
	header.write('data', 36, 'latin1');
	header.writeUInt32LE(samples.byteLength, 40);
	return Buffer.concat([header, samples]);
}

export function whisperRequest(account: WhisperAccount, samples: Uint8Array, language: string): WhisperRequest {
	return {
		address: `https://api.cloudflare.com/client/v4/accounts/${account.accountId}/ai/run/${WHISPER_MODEL}`,
		headers: { Authorization: `Bearer ${account.token}`, 'Content-Type': 'application/json' },
		body: JSON.stringify({
			audio: wavOf(samples).toString('base64'),
			task: 'transcribe',
			language: language.split('-')[0],
			vad_filter: true,
		}),
	};
}

export function readWhisperAnswer(status: number, body: string): WhisperAnswer {
	let answer: { result?: { text?: unknown }; errors?: Array<{ code?: unknown }> } | null = null;
	try {
		answer = JSON.parse(body);
	} catch {}
	const text = answer?.result?.text;
	if (status === 200 && typeof text === 'string') return { transcript: text.trim() };
	const codes = Array.isArray(answer?.errors) ? answer.errors.map((error) => Number(error?.code)) : [];
	if (codes.includes(DAILY_ALLOCATION_USED)) return { failure: 'exhausted', code: DAILY_ALLOCATION_USED };
	return { failure: 'failed', code: codes.find(Number.isInteger) ?? null };
}
