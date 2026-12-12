import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LIVE_DEMO_STREAM_LIMITS, openLiveDemoStream, openLiveDemoStreamCount } from './stream';

const decoder = new TextDecoder();

async function drain(response: Response): Promise<string[]> {
	const reader = (response.body as ReadableStream<Uint8Array>).getReader();
	const frames: string[] = [];
	for (;;) {
		const { done, value } = await reader.read();
		if (done) return frames;
		frames.push(decoder.decode(value));
	}
}

function payloads(frames: string[]) {
	return frames.filter((frame) => frame.startsWith('data: ')).map((frame) => JSON.parse(frame.slice(6)));
}

beforeEach(() => {
	vi.useFakeTimers();
});

afterEach(() => {
	vi.clearAllTimers();
	vi.useRealTimers();
});

describe('openLiveDemoStream', () => {
	it('streams synthetic events and ends itself before the function limit with an end frame', async () => {
		const response = openLiveDemoStream(() => 0.5);
		expect(response.headers.get('Content-Type')).toBe('text/event-stream');
		expect(openLiveDemoStreamCount()).toBe(1);

		const frames = drain(response);
		await vi.advanceTimersByTimeAsync(LIVE_DEMO_STREAM_LIMITS.maxDurationMs);
		const messages = payloads(await frames);

		expect(messages[0].type).toBe('init');
		expect(messages.at(-1)).toEqual({ type: 'end' });
		expect(messages.filter((message) => message.type === 'event').length).toBeGreaterThan(10);
		expect(messages.some((message) => 'sessionId' in (message.event ?? {}))).toBe(false);
		expect(openLiveDemoStreamCount()).toBe(0);
		expect(vi.getTimerCount()).toBe(0);
	});

	it('releases its slot and timers when the reader goes away', async () => {
		const response = openLiveDemoStream();
		const reader = (response.body as ReadableStream<Uint8Array>).getReader();
		await reader.read();
		await reader.cancel();

		expect(openLiveDemoStreamCount()).toBe(0);
		expect(vi.getTimerCount()).toBe(0);
	});

	it('refuses streams past the per-instance ceiling with a retry hint', async () => {
		const held = Array.from({ length: LIVE_DEMO_STREAM_LIMITS.maxConcurrentPerInstance }, () => openLiveDemoStream());
		const refused = openLiveDemoStream();

		expect(refused.status).toBe(503);
		expect(refused.headers.get('Retry-After')).toBe(String(LIVE_DEMO_STREAM_LIMITS.retryAfterSeconds));
		expect(openLiveDemoStreamCount()).toBe(LIVE_DEMO_STREAM_LIMITS.maxConcurrentPerInstance);

		await Promise.all(held.map((response) => response.body?.cancel()));
		expect(openLiveDemoStreamCount()).toBe(0);
	});
});
