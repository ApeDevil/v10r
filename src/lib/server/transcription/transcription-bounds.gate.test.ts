import { describe, expect, it, vi } from 'vitest';
import { memoryAllowanceLedger } from '#lib/server/http/allowance-ledger.ts';
import { RECORDING } from '#lib/voice-input/recording-limits.ts';
import { createTranscriptionService, TRANSCRIPTION_BOUNDS, WORKERS_AI_FREE } from './index.ts';

const DAY = 24 * 60 * 60_000;
const NOON = Date.UTC(2026, 11, 29, 12);

function counted() {
	const send = vi.fn(async () => ({ status: 200, body: JSON.stringify({ result: { text: 'heard' } }) }));
	const clock = { now: NOON };
	const service = createTranscriptionService({
		account: { accountId: 'a', token: 't' },
		ledger: memoryAllowanceLedger(),
		send,
		now: () => clock.now,
	});
	const record = (userId: string) => service.transcribe({ userId, samples: new Uint8Array(2), language: 'en-US' });
	return { send, clock, record };
}

describe('the resource contract of transcription', () => {
	it('keeps a full day of the longest recordings under half of the free allowance', () => {
		const minutes = TRANSCRIPTION_BOUNDS.uploadBytes / (RECORDING.sampleRate * RECORDING.bytesPerSample * 60);
		const neurons = TRANSCRIPTION_BOUNDS.sitePerDay * minutes * WORKERS_AI_FREE.neuronsPerAudioMinute;
		expect(neurons).toBeGreaterThan(0);
		expect(neurons).toBeLessThan(WORKERS_AI_FREE.neuronsPerDay / 2);
	});

	it('answers within the time a function may run', () => {
		expect(2 * TRANSCRIPTION_BOUNDS.countWaitMs + TRANSCRIPTION_BOUNDS.answerWaitMs).toBeLessThan(30_000);
	});

	it('refuses the recording after the last one of a minute', async () => {
		const { send, record } = counted();
		for (let i = 0; i < TRANSCRIPTION_BOUNDS.perPersonPerMinute; i++)
			expect(await record('ada')).toEqual({ transcript: 'heard' });
		expect(await record('ada')).toEqual({ refused: 'too-fast', retryAfterSeconds: 60 });
		expect(send).toHaveBeenCalledTimes(TRANSCRIPTION_BOUNDS.perPersonPerMinute);
		expect(await record('grace')).toEqual({ transcript: 'heard' });
	});

	it("refuses the recording after a person's last one of the day, until midnight UTC", async () => {
		const { send, clock, record } = counted();
		for (let i = 0; i < TRANSCRIPTION_BOUNDS.perPersonPerDay; i++) {
			expect(await record('ada')).toEqual({ transcript: 'heard' });
			clock.now += 60_000;
		}
		expect(await record('ada')).toMatchObject({ refused: 'person-limit' });
		expect(send).toHaveBeenCalledTimes(TRANSCRIPTION_BOUNDS.perPersonPerDay);
		clock.now = NOON + DAY / 2;
		expect(await record('ada')).toEqual({ transcript: 'heard' });
	});

	it('refuses everybody after the last recording of the site for the day', async () => {
		const { send, record } = counted();
		for (let i = 0; i < TRANSCRIPTION_BOUNDS.sitePerDay; i++)
			expect(await record(`person-${i}`)).toEqual({ transcript: 'heard' });
		expect(await record('late')).toEqual({ refused: 'site-limit', retryAfterSeconds: DAY / 2 / 1000 });
		expect(send).toHaveBeenCalledTimes(TRANSCRIPTION_BOUNDS.sitePerDay);
	});
});
