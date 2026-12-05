import { CacheError, redis } from '#lib/server/cache/index.ts';
import { assertShowcaseCacheKey } from './guards';
import { forgetShowcaseRead } from './queries';

/** Every write forgets this instance's read of the keys, so the writer sees the change at once. */
function requireRedis() {
	if (!redis) throw new CacheError('credentials', 'Redis is not configured');
	return redis;
}

export async function setString(key: string, value: string, ttl?: number): Promise<void> {
	const r = requireRedis();
	assertShowcaseCacheKey(key);
	forgetShowcaseRead();
	if (ttl && ttl > 0) {
		await r.set(key, value, { ex: ttl });
	} else {
		await r.set(key, value);
	}
}

export async function incrementCounter(key: string, amount = 1): Promise<number> {
	const r = requireRedis();
	assertShowcaseCacheKey(key);
	forgetShowcaseRead();
	return r.incrby(key, amount);
}

export async function decrementCounter(key: string, amount = 1): Promise<number> {
	const r = requireRedis();
	assertShowcaseCacheKey(key);
	forgetShowcaseRead();
	return r.decrby(key, amount);
}

export async function setHashField(key: string, field: string, value: string): Promise<void> {
	const r = requireRedis();
	assertShowcaseCacheKey(key);
	forgetShowcaseRead();
	await r.hset(key, { [field]: value });
}

export async function deleteHashField(key: string, field: string): Promise<void> {
	const r = requireRedis();
	assertShowcaseCacheKey(key);
	forgetShowcaseRead();
	await r.hdel(key, field);
}

export async function addToSortedSet(key: string, member: string, score: number): Promise<void> {
	const r = requireRedis();
	assertShowcaseCacheKey(key);
	forgetShowcaseRead();
	await r.zadd(key, { score, member });
}

export async function removeFromSortedSet(key: string, member: string): Promise<void> {
	const r = requireRedis();
	assertShowcaseCacheKey(key);
	forgetShowcaseRead();
	await r.zrem(key, member);
}

export async function pushToList(key: string, value: string, side: 'left' | 'right' = 'right'): Promise<void> {
	const r = requireRedis();
	assertShowcaseCacheKey(key);
	forgetShowcaseRead();
	if (side === 'left') {
		await r.lpush(key, value);
	} else {
		await r.rpush(key, value);
	}
}

export async function popFromList(key: string, side: 'left' | 'right' = 'left'): Promise<string | null> {
	const r = requireRedis();
	assertShowcaseCacheKey(key);
	forgetShowcaseRead();
	if (side === 'left') {
		return r.lpop(key);
	}
	return r.rpop(key);
}

/** Sliding TTL: refresh the TTL to a new value, returns the new TTL. */
export async function slideTtl(key: string, seconds: number): Promise<number> {
	const r = requireRedis();
	assertShowcaseCacheKey(key);
	forgetShowcaseRead();
	await r.expire(key, seconds);
	return r.ttl(key);
}
