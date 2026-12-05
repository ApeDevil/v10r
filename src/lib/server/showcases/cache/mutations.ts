import type { Redis } from '@upstash/redis';
import { CacheError, redis } from '#lib/server/cache/index.ts';
import { assertShowcaseCacheKey } from './guards';
import { forgetShowcaseRead } from './queries';

/**
 * Run one write against a showcase key, then forget this instance's read of the keys, so the writer
 * sees the change at once. Forgotten after the write: a read that ran during it could hold the keys
 * as they were before, and `forgetShowcaseRead` also stops a read already in flight from being kept.
 */
async function writeShowcaseKey<T>(key: string, write: (r: Redis) => Promise<T>): Promise<T> {
	if (!redis) throw new CacheError('credentials', 'Redis is not configured');
	assertShowcaseCacheKey(key);
	try {
		return await write(redis);
	} finally {
		forgetShowcaseRead();
	}
}

export async function setString(key: string, value: string, ttl?: number): Promise<void> {
	await writeShowcaseKey(key, (r) => (ttl && ttl > 0 ? r.set(key, value, { ex: ttl }) : r.set(key, value)));
}

export async function incrementCounter(key: string, amount = 1): Promise<number> {
	return writeShowcaseKey(key, (r) => r.incrby(key, amount));
}

export async function decrementCounter(key: string, amount = 1): Promise<number> {
	return writeShowcaseKey(key, (r) => r.decrby(key, amount));
}

export async function setHashField(key: string, field: string, value: string): Promise<void> {
	await writeShowcaseKey(key, (r) => r.hset(key, { [field]: value }));
}

export async function deleteHashField(key: string, field: string): Promise<void> {
	await writeShowcaseKey(key, (r) => r.hdel(key, field));
}

export async function addToSortedSet(key: string, member: string, score: number): Promise<void> {
	await writeShowcaseKey(key, (r) => r.zadd(key, { score, member }));
}

export async function removeFromSortedSet(key: string, member: string): Promise<void> {
	await writeShowcaseKey(key, (r) => r.zrem(key, member));
}

export async function pushToList(key: string, value: string, side: 'left' | 'right' = 'right'): Promise<void> {
	await writeShowcaseKey(key, (r) => (side === 'left' ? r.lpush(key, value) : r.rpush(key, value)));
}

export async function popFromList(key: string, side: 'left' | 'right' = 'left'): Promise<string | null> {
	return writeShowcaseKey(key, (r) => (side === 'left' ? r.lpop<string>(key) : r.rpop<string>(key)));
}

/** Sliding TTL: refresh the TTL to a new value, returns the new TTL. */
export async function slideTtl(key: string, seconds: number): Promise<number> {
	return writeShowcaseKey(key, async (r) => {
		await r.expire(key, seconds);
		return r.ttl(key);
	});
}
