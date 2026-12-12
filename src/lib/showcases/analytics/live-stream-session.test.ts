import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
	LIVE_STREAM_RETRY_BASE_MS,
	LIVE_STREAM_RETRY_CAP_MS,
	LIVE_STREAMS_PER_START,
	type LiveStreamSource,
	type LiveStreamStatus,
	retryDelayMs,
	startLiveStreamSession,
} from './live-stream-session';

class FakeSource implements LiveStreamSource {
	onopen: ((event: Event) => void) | null = null;
	onmessage: ((message: MessageEvent<string>) => void) | null = null;
	onerror: ((event: Event) => void) | null = null;
	closed = false;
	close() {
		this.closed = true;
	}
	send(payload: object) {
		this.onmessage?.(new MessageEvent('message', { data: JSON.stringify(payload) }));
	}
	opened() {
		this.onopen?.(new Event('open'));
	}
	failed() {
		this.onerror?.(new Event('error'));
	}
}

function harness(random = () => 0.5) {
	const sources: FakeSource[] = [];
	const statuses: LiveStreamStatus[] = [];
	const data: unknown[] = [];
	const session = startLiveStreamSession({
		url: '/api/analytics/stream',
		connect: () => {
			const source = new FakeSource();
			sources.push(source);
			return source;
		},
		onData: (message) => data.push(message),
		onStatus: (status) => statuses.push(status),
		random,
	});
	const current = () => sources[sources.length - 1];
	const open = () => sources.filter((source) => !source.closed).length;
	return { session, sources, statuses, data, current, open };
}

beforeEach(() => {
	vi.useFakeTimers();
});

afterEach(() => {
	vi.clearAllTimers();
	vi.useRealTimers();
});

describe('startLiveStreamSession', () => {
	it('opens one stream and forwards its messages while live', () => {
		const h = harness();
		h.current().opened();
		h.current().send({ type: 'event', event: { id: 1 } });

		expect(h.sources).toHaveLength(1);
		expect(h.statuses).toEqual(['connecting', 'live']);
		expect(h.data).toEqual([{ type: 'event', event: { id: 1 } }]);
	});

	it('stops at the server deadline and never reconnects on its own', () => {
		const h = harness();
		h.current().opened();
		h.current().send({ type: 'end' });
		vi.advanceTimersByTime(60 * 60_000);

		expect(h.sources).toHaveLength(1);
		expect(h.open()).toBe(0);
		expect(h.statuses.at(-1)).toBe('ended');
	});

	it('retries a failing stream a bounded number of times, then falls back', () => {
		const h = harness();
		for (let attempt = 1; attempt <= LIVE_STREAMS_PER_START; attempt++) {
			expect(h.sources).toHaveLength(attempt);
			h.current().failed();
			expect(h.open()).toBe(0);
			vi.advanceTimersByTime(LIVE_STREAM_RETRY_CAP_MS);
		}
		vi.advanceTimersByTime(60 * 60_000);

		expect(h.sources).toHaveLength(LIVE_STREAMS_PER_START);
		expect(h.statuses.at(-1)).toBe('unavailable');
	});

	it('counts a stream that opened and then dropped against the same budget', () => {
		const h = harness();
		for (let attempt = 0; attempt < 10; attempt++) {
			h.current().opened();
			h.current().failed();
			vi.advanceTimersByTime(LIVE_STREAM_RETRY_CAP_MS);
		}

		expect(h.sources).toHaveLength(LIVE_STREAMS_PER_START);
		expect(h.statuses.at(-1)).toBe('unavailable');
	});

	it('waits with backoff and jitter before each retry', () => {
		const h = harness(() => 0);
		h.current().failed();
		vi.advanceTimersByTime(retryDelayMs(1, () => 0) - 1);
		expect(h.sources).toHaveLength(1);
		vi.advanceTimersByTime(1);
		expect(h.sources).toHaveLength(2);
	});

	it('stops without a pending retry and resumes with a fresh budget', () => {
		const h = harness();
		h.current().failed();
		h.session.stop();
		vi.advanceTimersByTime(60 * 60_000);
		expect(h.sources).toHaveLength(1);

		h.session.resume();
		expect(h.sources).toHaveLength(2);
		expect(h.open()).toBe(1);
		for (let attempt = 0; attempt < LIVE_STREAMS_PER_START; attempt++) {
			h.current().failed();
			vi.advanceTimersByTime(LIVE_STREAM_RETRY_CAP_MS);
		}
		expect(h.sources).toHaveLength(1 + LIVE_STREAMS_PER_START);
	});

	it('closes the stream and the pending retry when stopped', () => {
		const h = harness();
		h.current().opened();
		h.session.stop();
		expect(h.open()).toBe(0);

		const failing = harness();
		failing.current().failed();
		failing.session.stop();
		vi.advanceTimersByTime(60 * 60_000);
		expect(failing.sources).toHaveLength(1);
		expect(vi.getTimerCount()).toBe(0);
	});

	it('resume never leaves two streams open', () => {
		const h = harness();
		h.current().opened();
		h.session.resume();
		h.session.resume();
		expect(h.sources).toHaveLength(3);
		expect(h.open()).toBe(1);
	});
});

describe('retryDelayMs', () => {
	it('doubles from the base, stays within the cap and keeps half the delay as a floor', () => {
		const baseDelayMs = LIVE_STREAM_RETRY_BASE_MS;
		const maxDelayMs = LIVE_STREAM_RETRY_CAP_MS;
		expect(retryDelayMs(1, () => 0)).toBe(baseDelayMs / 2);
		expect(retryDelayMs(1, () => 1)).toBe(baseDelayMs);
		expect(retryDelayMs(2, () => 1)).toBe(baseDelayMs * 2);
		expect(retryDelayMs(10, () => 1)).toBe(maxDelayMs);
	});
});
