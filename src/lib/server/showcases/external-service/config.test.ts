/**
 * The lab's limiter policy, run through the real `createLimiter` against a limiter store
 * that is slow, failing or absent. A slow store refuses: the buckets share one store, and
 * they are the only cap on the lab's outbound calls, and so on the free host's hours. A
 * failing or absent store still caps — in process memory — so the lab keeps working
 * without letting a caller past the bucket's maximum.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LAB_LIMITER_POLICY } from './config';

afterEach(() => {
	vi.useRealTimers();
	vi.resetModules();
	vi.clearAllMocks();
});

type Store = 'slow' | 'failing' | 'absent';

async function decide(store: Store, attempts = 1) {
	vi.doMock('#lib/server/cache/index.ts', () => ({ redis: store === 'absent' ? null : {} }));
	vi.doMock('$app/env', () => ({ dev: false, building: false, browser: false }));
	vi.doMock('@upstash/ratelimit', () => ({
		Ratelimit: class {
			static slidingWindow() {
				return {};
			}
			limit() {
				return store === 'slow' ? new Promise(() => {}) : Promise.reject(new Error('ECONNREFUSED'));
			}
		},
	}));
	vi.spyOn(console, 'error').mockImplementation(() => {});
	const { createLimiter } = await import('#lib/server/http/rate-limit.ts');
	const limiter = createLimiter('rl:test', 20, '60 s', LAB_LIMITER_POLICY);
	vi.useFakeTimers();
	let success = false;
	for (let i = 0; i < attempts; i++) {
		const decision = limiter.limit('203.0.113.7');
		await vi.advanceTimersByTimeAsync(2_000);
		success = (await decision).success;
	}
	return success;
}

describe('lab limiter policy', () => {
	it('a slow store refuses', async () => {
		expect(await decide('slow')).toBe(false);
	});

	it.each<Store>(['failing', 'absent'])('a %s store admits, then caps locally at the maximum', async (store) => {
		expect(await decide(store)).toBe(true);
		vi.useRealTimers();
		vi.resetModules();
		expect(await decide(store, 21)).toBe(false);
	});
});
