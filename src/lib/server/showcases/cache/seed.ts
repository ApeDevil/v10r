import type { CacheEntry } from '#lib/server/cache/index.ts';
import { CacheError, redis } from '#lib/server/cache/index.ts';
import { SHOWCASE_CACHE_PREFIX } from './guards';
import { writeShowcaseKeys } from './queries';
import { SEED_ENTRIES, type SeedEntry } from './seed-entries';

function requireRedis() {
	if (!redis) throw new CacheError('credentials', 'Redis is not configured');
	return redis;
}

/** Delete all showcase keys and re-populate with seed data. */
export async function reseedCache(): Promise<{ keyCount: number }> {
	const r = requireRedis();
	return writeShowcaseKeys(() => reseed(r));
}

async function reseed(r: ReturnType<typeof requireRedis>): Promise<{ keyCount: number }> {
	const existing = await r.keys(`${SHOWCASE_CACHE_PREFIX}*`);
	if (existing.length > 0) {
		await r.del(...existing);
	}

	await writeSeed(r, SEED_ENTRIES);

	const keys = await r.keys(`${SHOWCASE_CACHE_PREFIX}*`);
	return { keyCount: keys.length };
}

function writeEntry(r: ReturnType<typeof requireRedis>, entry: SeedEntry): Promise<unknown> {
	switch (entry.type) {
		case 'string':
			return entry.ttl > 0 ? r.set(entry.key, entry.value, { ex: entry.ttl }) : r.set(entry.key, entry.value);
		case 'hash':
			return r.hset(entry.key, entry.value);
		case 'zset': {
			const [first, ...rest] = entry.value;
			return r.zadd(entry.key, first, ...rest);
		}
		case 'list':
			return r.rpush(entry.key, ...entry.value);
	}
}

async function writeSeed(r: ReturnType<typeof requireRedis>, entries: readonly SeedEntry[]): Promise<void> {
	await Promise.all(entries.map((entry) => writeEntry(r, entry)));
}

/** Outside the showcase prefix, so a reseed cannot delete it and no page lists it. */
const REFILL_LOCK = 'lock:showcase-cache-refill';
export const REFILL_INTERVAL_SECONDS = 60;
let lastRefillAt = Number.NEGATIVE_INFINITY;

/**
 * Puts back what a first visitor needs to see: the whole seed when the showcase holds no key, the
 * expiring keys when all of them have expired. At most once per interval, across instances.
 */
export async function refillShowcase(entries: readonly CacheEntry[], now = Date.now()): Promise<boolean> {
	const missing =
		entries.length === 0
			? SEED_ENTRIES
			: entries.some((entry) => entry.ttl > 0)
				? []
				: SEED_ENTRIES.filter((entry) => entry.ttl > 0);
	if (missing.length === 0 || now - lastRefillAt < REFILL_INTERVAL_SECONDS * 1000) return false;
	lastRefillAt = now;
	const r = requireRedis();
	const claimed = await r.set(REFILL_LOCK, 1, { nx: true, ex: REFILL_INTERVAL_SECONDS });
	if (claimed !== 'OK') return false;
	await writeShowcaseKeys(() => writeSeed(r, missing));
	return true;
}
