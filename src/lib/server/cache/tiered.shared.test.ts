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

describe('the walk outward', () => {
	it('answers from local, then shared, then nothing, and promotes a shared hit', async () => {
		const writer = await startCacheInstance(redis);
		const reader = await startCacheInstance(redis);
		const policy = writer.definePolicy({ namespace: 'totals', ttl: 60, staleFor: 30, scope: 'shared', jitter: 0 });
		const key = writer.cacheKey(policy, { id: 'all' });

		expect(await reader.readTiered(policy, key)).toBeNull();
		await writer.writeTiered(policy, key, 7);
		expect(redis.ttlSeconds(key)).toBe(90);

		expect(await reader.readTiered(policy, key)).toMatchObject({ value: 7, tier: 'shared', fresh: true });
		const sent = redis.commands.length;
		expect(await reader.readTiered(policy, key)).toMatchObject({ value: 7, tier: 'local' });
		expect(redis.commands).toHaveLength(sent);
	});

	it('keeps a per-user value out of the local tier but shares it under its owner only', async () => {
		const writer = await startCacheInstance(redis);
		const reader = await startCacheInstance(redis);
		const policy = writer.definePolicy({ namespace: 'inbox', ttl: 60, scope: 'per-user' });
		await writer.writeTiered(policy, writer.cacheKey(policy, { id: 'unread', owner: 'u1' }), 3);

		expect(await reader.readTiered(policy, reader.cacheKey(policy, { id: 'unread', owner: 'u1' }))).toMatchObject({
			value: 3,
			tier: 'shared',
		});
		expect(await reader.readTiered(policy, reader.cacheKey(policy, { id: 'unread', owner: 'u2' }))).toBeNull();
	});

	it('treats a failing Redis as a miss and keeps a value written meanwhile in memory', async () => {
		const instance = await startCacheInstance(redis);
		const policy = instance.definePolicy({ namespace: 'totals', ttl: 60, scope: 'shared' });
		const key = instance.cacheKey(policy, { id: 'all' });
		redis.fail('all');

		expect(await instance.readTiered(policy, key)).toBeNull();
		await expect(instance.writeTiered(policy, key, 7)).resolves.toBeUndefined();
		expect(await instance.readTiered(policy, key)).toMatchObject({ value: 7, tier: 'local' });
	});
});
