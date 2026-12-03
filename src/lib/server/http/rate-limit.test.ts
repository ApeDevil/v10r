/**
 * The rate-limit factory's failure posture is a security AND availability contract:
 *  - dev + no Redis → passthrough (don't block local work)
 *  - prod + no Redis → count in process memory (still bounded, never refuse everyone)
 *  - prod + Redis throws at runtime → the same local count (not a 500, not a blanket 429)
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => {
	vi.resetModules();
	vi.clearAllMocks();
});

async function loadWith(opts: { redis: unknown; dev: boolean; ratelimit?: unknown }) {
	vi.doMock('#lib/server/cache/index.ts', () => ({ redis: opts.redis }));
	vi.doMock('$app/env', () => ({ dev: opts.dev, building: false, browser: false }));
	if (opts.ratelimit) {
		vi.doMock('@upstash/ratelimit', () => ({ Ratelimit: opts.ratelimit }));
	}
	return import('./rate-limit');
}

describe('createLimiter failure posture', () => {
	it('passes through in dev when Redis is unavailable', async () => {
		const { createLimiter } = await loadWith({ redis: null, dev: true });
		const limiter = createLimiter('rl:test', 5, '1 m');
		expect(await limiter.limit('id')).toEqual({ success: true, reset: 0 });
	});

	it('counts locally in prod when Redis is unavailable: admits up to max, then refuses', async () => {
		const { createLimiter } = await loadWith({ redis: null, dev: false });
		const limiter = createLimiter('rl:test', 2, '1 m');
		expect((await limiter.limit('id')).success).toBe(true);
		expect((await limiter.limit('id')).success).toBe(true);
		const third = await limiter.limit('id');
		expect(third.success).toBe(false);
		expect(third.reset).toBeGreaterThan(Date.now());
		// Buckets stay per key.
		expect((await limiter.limit('other')).success).toBe(true);
	});

	it('counts locally (not 500, not a blanket refusal) when Redis throws at runtime', async () => {
		class ThrowingRatelimit {
			static slidingWindow() {
				return {};
			}
			limit() {
				return Promise.reject(new Error('ECONNREFUSED'));
			}
		}
		const { createLimiter } = await loadWith({ redis: {}, dev: false, ratelimit: ThrowingRatelimit });
		const limiter = createLimiter('rl:test', 1, '1 m');
		expect((await limiter.limit('id')).success).toBe(true);
		const second = await limiter.limit('id');
		expect(second.success).toBe(false);
		expect(second.reset).toBeGreaterThan(Date.now());
	});

	it('passes through the SDK result on success', async () => {
		class OkRatelimit {
			static slidingWindow() {
				return {};
			}
			limit() {
				return Promise.resolve({ success: true, reset: 123, limit: 5, remaining: 4 });
			}
		}
		const { createLimiter } = await loadWith({ redis: {}, dev: false, ratelimit: OkRatelimit });
		const limiter = createLimiter('rl:test', 5, '1 m');
		expect(await limiter.limit('id')).toEqual({ success: true, reset: 123 });
	});

	it('still accepts the bare TimeoutPolicy string form', async () => {
		vi.useFakeTimers();
		try {
			class HangingRatelimit {
				static slidingWindow() {
					return {};
				}
				limit() {
					return new Promise(() => {});
				}
			}
			const { createLimiter } = await loadWith({ redis: {}, dev: false, ratelimit: HangingRatelimit });
			const pending = createLimiter('rl:test', 5, '1 m', 'closed').limit('id');
			await vi.advanceTimersByTimeAsync(1000);
			expect((await pending).success).toBe(false);
		} finally {
			vi.useRealTimers();
		}
	});
});

/**
 * `onError` governs UNAVAILABLE, not SLOW. The distinction matters most at the
 * boot branch: a missing UPSTASH_* in prod picks the fallback before any per-call
 * wrapper runs, so it has to be one that keeps the feature alive.
 */
describe('createLimiter onError policy', () => {
	it('defaults to local, so no call site can refuse everyone', async () => {
		const { createLimiter } = await loadWith({ redis: null, dev: false });
		const limiter = createLimiter('rl:test', 1, '1 m', {});
		expect((await limiter.limit('id')).success).toBe(true);
		expect((await limiter.limit('id')).success).toBe(false);
	});

	it('passes through at BOOT when Redis is unconfigured and onError is open', async () => {
		// The branch that actually fires in production misconfiguration.
		const { createLimiter } = await loadWith({ redis: null, dev: false });
		const limiter = createLimiter('rl:test', 5, '1 m', { onError: 'open' });
		expect(await limiter.limit('id')).toEqual({ success: true, reset: 0 });
		expect(await limiter.peek('id')).toEqual({ remaining: Number.POSITIVE_INFINITY, reset: 0 });
	});

	it('passes through at RUNTIME when Redis throws and onError is open', async () => {
		class ThrowingRatelimit {
			static slidingWindow() {
				return {};
			}
			limit() {
				return Promise.reject(new Error('ECONNREFUSED'));
			}
			getRemaining() {
				return Promise.reject(new Error('ECONNREFUSED'));
			}
		}
		const { createLimiter } = await loadWith({ redis: {}, dev: false, ratelimit: ThrowingRatelimit });
		const limiter = createLimiter('rl:test', 5, '1 m', { onError: 'open' });
		expect(await limiter.limit('id')).toEqual({ success: true, reset: 0 });
		expect(await limiter.peek('id')).toEqual({ remaining: 5, reset: 0 });
	});

	it('keeps onError and onTimeout independent', async () => {
		vi.useFakeTimers();
		try {
			class HangingRatelimit {
				static slidingWindow() {
					return {};
				}
				limit() {
					return new Promise(() => {});
				}
			}
			const { createLimiter } = await loadWith({ redis: {}, dev: false, ratelimit: HangingRatelimit });
			// Unavailable → allow; slow → deny. Neither policy implies the other.
			const limiter = createLimiter('rl:test', 5, '1 m', { onError: 'open', onTimeout: 'closed' });
			const pending = limiter.limit('id');
			await vi.advanceTimersByTimeAsync(1000);
			expect((await pending).success).toBe(false);
		} finally {
			vi.useRealTimers();
		}
	});
});

describe('createLimiter peek (read without consuming)', () => {
	it('reports open quota in dev when Redis is unavailable', async () => {
		const { createLimiter } = await loadWith({ redis: null, dev: true });
		const limiter = createLimiter('rl:test', 5, '1 m');
		expect(await limiter.peek('id')).toEqual({ remaining: Number.POSITIVE_INFINITY, reset: 0 });
	});

	it('reports the local count in prod when Redis is unavailable', async () => {
		const { createLimiter } = await loadWith({ redis: null, dev: false });
		const limiter = createLimiter('rl:test', 2, '1 m');
		expect((await limiter.peek('id')).remaining).toBe(2);
		await limiter.limit('id');
		await limiter.limit('id');
		const result = await limiter.peek('id');
		expect(result.remaining).toBe(0);
		expect(result.reset).toBeGreaterThan(Date.now());
	});

	it('passes through the SDK result on success', async () => {
		class OkRatelimit {
			static slidingWindow() {
				return {};
			}
			getRemaining() {
				return Promise.resolve({ remaining: 4, reset: 123 });
			}
		}
		const { createLimiter } = await loadWith({ redis: {}, dev: false, ratelimit: OkRatelimit });
		const limiter = createLimiter('rl:test', 5, '1 m');
		expect(await limiter.peek('id')).toEqual({ remaining: 4, reset: 123 });
	});

	it('reads the local count when Redis throws at runtime', async () => {
		class ThrowingRatelimit {
			static slidingWindow() {
				return {};
			}
			limit() {
				return Promise.reject(new Error('ECONNREFUSED'));
			}
			getRemaining() {
				return Promise.reject(new Error('ECONNREFUSED'));
			}
		}
		const { createLimiter } = await loadWith({ redis: {}, dev: false, ratelimit: ThrowingRatelimit });
		const limiter = createLimiter('rl:test', 5, '1 m');
		expect((await limiter.peek('id')).remaining).toBe(5);
		await limiter.limit('id');
		expect((await limiter.peek('id')).remaining).toBe(4);
	});

	it('fails OPEN when Redis hangs past the bounded timeout', async () => {
		vi.useFakeTimers();
		try {
			class HangingRatelimit {
				static slidingWindow() {
					return {};
				}
				getRemaining() {
					return new Promise(() => {});
				}
			}
			const { createLimiter } = await loadWith({ redis: {}, dev: false, ratelimit: HangingRatelimit });
			const limiter = createLimiter('rl:test', 5, '1 m');
			const pending = limiter.peek('id');
			await vi.advanceTimersByTimeAsync(1000);
			expect(await pending).toEqual({ remaining: 5, reset: 0 });
		} finally {
			vi.useRealTimers();
		}
	});
});

describe('createLocalLimiter', () => {
	it('slides: a slot frees once its hit leaves the window', async () => {
		vi.useFakeTimers();
		try {
			const { createLocalLimiter } = await loadWith({ redis: null, dev: false });
			const limiter = createLocalLimiter(1, '1 m');
			expect((await limiter.limit('id')).success).toBe(true);
			expect((await limiter.limit('id')).success).toBe(false);
			vi.advanceTimersByTime(60_001);
			expect((await limiter.limit('id')).success).toBe(true);
		} finally {
			vi.useRealTimers();
		}
	});

	it('forgets the oldest key past the key ceiling, so a crawl cannot grow memory', async () => {
		const { createLocalLimiter, LOCAL_LIMITER_MAX_KEYS } = await loadWith({ redis: null, dev: false });
		const limiter = createLocalLimiter(1, '1 h');
		await limiter.limit('first');
		for (let i = 0; i < LOCAL_LIMITER_MAX_KEYS; i++) await limiter.limit(`k${i}`);
		expect((await limiter.limit('first')).success).toBe(true);
	});

	it('reads every window spelling the SDK accepts', async () => {
		const { durationMs } = await loadWith({ redis: null, dev: false });
		expect(durationMs('1 m')).toBe(60_000);
		expect(durationMs('1m')).toBe(60_000);
		expect(durationMs('60 s')).toBe(60_000);
		expect(durationMs('24 h')).toBe(86_400_000);
		expect(durationMs('1 d')).toBe(86_400_000);
	});
});

describe('isDocumentRequest', () => {
	async function load() {
		return loadWith({ redis: null, dev: true });
	}

	it('detects a top-level navigation via Sec-Fetch-Dest', async () => {
		const { isDocumentRequest } = await load();
		expect(isDocumentRequest(new Headers({ 'sec-fetch-dest': 'document' }))).toBe(true);
	});

	it('treats Sec-Fetch-Dest as authoritative over Accept', async () => {
		const { isDocumentRequest } = await load();
		expect(isDocumentRequest(new Headers({ 'sec-fetch-dest': 'empty', accept: 'text/html' }))).toBe(false);
		expect(isDocumentRequest(new Headers({ 'sec-fetch-dest': 'iframe', accept: 'text/html' }))).toBe(false);
	});

	it('falls back to Accept sniffing when Sec-Fetch-Dest is absent', async () => {
		const { isDocumentRequest } = await load();
		expect(isDocumentRequest(new Headers({ accept: 'text/html,application/xhtml+xml' }))).toBe(true);
		expect(isDocumentRequest(new Headers({ accept: 'application/json' }))).toBe(false);
	});

	it('defaults to non-document with no signal headers', async () => {
		const { isDocumentRequest } = await load();
		expect(isDocumentRequest(new Headers())).toBe(false);
	});
});
