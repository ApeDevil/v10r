import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSharedRedis, type SharedRedis, startCacheInstance } from './shared-redis.fixture';

let redis: SharedRedis;

beforeEach(() => {
	vi.useFakeTimers({ now: Date.parse('2026-12-23T12:00:00Z') });
	vi.spyOn(console, 'error').mockImplementation(() => {});
	redis = createSharedRedis();
});

afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
});

const later = (seconds: number) => vi.setSystemTime(Date.now() + seconds * 1000);

describe('claimRefresh across instances', () => {
	it('grants one claim in one command that already carries its expiry', async () => {
		const a = await startCacheInstance(redis);
		const b = await startCacheInstance(redis);

		expect(await a.claimRefresh('k')).toBe(true);
		expect(redis.commands).toEqual(['set']);
		expect(redis.ttlSeconds('refresh:k')).toBe(a.RECLAIMABLE_AFTER_SECONDS);
		expect(await b.claimRefresh('k')).toBe(false);
	});

	it('frees the claim of a dead leader at its expiry, not before', async () => {
		const dead = await startCacheInstance(redis);
		const next = await startCacheInstance(redis);
		await dead.claimRefresh('k');

		later(dead.RECLAIMABLE_AFTER_SECONDS - 1);
		expect(await next.claimRefresh('k')).toBe(false);
		later(1);
		expect(await next.claimRefresh('k')).toBe(true);
	});

	it('lets the refresh proceed when Redis fails', async () => {
		const a = await startCacheInstance(redis);
		redis.fail('all');
		expect(await a.claimRefresh('k')).toBe(true);
	});
});

describe('a caller with nothing to serve', () => {
	it('computes while another instance holds the claim, instead of waiting for it', async () => {
		const holder = await startCacheInstance(redis);
		const cold = await startCacheInstance(redis);
		const policy = cold.definePolicy({ namespace: 'feed', ttl: 60, staleFor: 60, scope: 'shared' });
		await holder.claimRefresh(cold.cacheKey(policy, { id: 'latest' }));

		const read = await cold.readThrough(policy, { id: 'latest' }, async () => 'computed');
		expect(read).toMatchObject({ value: 'computed', tier: 'origin' });
	});
});
