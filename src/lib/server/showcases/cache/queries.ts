import { Ratelimit } from '@upstash/ratelimit';
import type {
	CacheConnectionInfo,
	CacheEntry,
	CacheEntryDetail,
	CacheShowcaseStats,
	RateLimitResult,
	RedisType,
	TtlSnapshot,
} from '#lib/server/cache/index.ts';
import { CacheError, redis } from '#lib/server/cache/index.ts';
import { SHOWCASE_CACHE_PREFIX } from './guards';

// Module-level ephemeral cache for rate limiter (persists across warm invocations)
const ephemeralCache = new Map();

function requireRedis() {
	if (!redis) throw new CacheError('credentials', 'Redis is not configured');
	return redis;
}

/**
 * How often one instance reads the showcase's keys from Redis for a page view.
 *
 * Every view of these pages listed the keys (`KEYS`) and asked each one's type and TTL: about four
 * commands per key per view, on an anonymous page, against a free quota that a crawl had already
 * exhausted once (docs/stack/ops/cost-safety.md). One read per interval per instance shows the same
 * thing; a write through this showcase forgets the read, so the writer sees their change at once.
 */
export const SHOWCASE_READ_INTERVAL_MS = 30_000;
/** "Test again" asks for a fresh read, but not more often than this per instance. */
export const SHOWCASE_FRESH_READ_INTERVAL_MS = 5_000;

interface ShowcaseRead {
	entries: CacheEntry[];
	latencyMs: number;
	readAt: number;
}

let lastRead: ShowcaseRead | null = null;
/**
 * Bumped by every write through the showcase. A read is kept only if no write began or ended
 * while it ran: a read that started before a write finished may hold the keys as they were
 * before it, and caching it would show the writer stale keys for a whole interval.
 */
let generation = 0;
let reading: { generation: number; promise: Promise<ShowcaseRead> } | null = null;

async function readShowcaseKeys(): Promise<ShowcaseRead> {
	const r = requireRedis();
	const start = performance.now();
	await r.ping();
	const latencyMs = Math.round((performance.now() - start) * 100) / 100;

	const keys = await r.keys(`${SHOWCASE_CACHE_PREFIX}*`);
	// Parallel TYPE + TTL for each key (auto-pipelined by @upstash/redis)
	const entries = await Promise.all(
		keys.map(async (key) => {
			const [type, ttl] = await Promise.all([r.type(key) as Promise<RedisType>, r.ttl(key)]);
			return { key, type, ttl };
		}),
	);
	return { entries: entries.sort((a, b) => a.key.localeCompare(b.key)), latencyMs, readAt: Date.now() };
}

/** The showcase's keys as last read on this instance, read again once the interval has passed. */
async function showcaseRead(fresh = false, now = Date.now()): Promise<ShowcaseRead> {
	const interval = fresh ? SHOWCASE_FRESH_READ_INTERVAL_MS : SHOWCASE_READ_INTERVAL_MS;
	if (lastRead && now - lastRead.readAt < interval) return lastRead;
	const started = generation;
	// Concurrent views share one read, but never one that a write has overtaken.
	if (reading?.generation !== started) {
		const promise = readShowcaseKeys().finally(() => {
			if (reading?.promise === promise) reading = null;
		});
		reading = { generation: started, promise };
	}
	const read = await reading.promise;
	// A write during the read: answer this view with it, but do not keep it for the next.
	if (generation === started) lastRead = read;
	return read;
}

/** A write through the showcase changed the keys: the next view reads them again. */
export function forgetShowcaseRead(): void {
	generation++;
	lastRead = null;
}

/**
 * Run a write through the showcase. The read is forgotten before the write, so no view joins a
 * read from before it, and again after, so a read that ran during the write is not kept.
 */
export async function writeShowcaseKeys<T>(write: () => Promise<T>): Promise<T> {
	forgetShowcaseRead();
	try {
		return await write();
	} finally {
		forgetShowcaseRead();
	}
}

/** The entries of a read, their TTLs counted down by the time since it; expired ones dropped. */
function agedEntries(read: ShowcaseRead, now = Date.now()): CacheEntry[] {
	const elapsed = Math.floor((now - read.readAt) / 1000);
	if (elapsed <= 0) return read.entries;
	return read.entries
		.map((entry) => (entry.ttl > 0 ? { ...entry, ttl: entry.ttl - elapsed } : entry))
		.filter((entry) => entry.ttl === -1 || entry.ttl > 0);
}

export async function verifyConnection(fresh = false): Promise<CacheConnectionInfo> {
	const read = await showcaseRead(fresh);
	return {
		connected: true,
		latencyMs: read.latencyMs,
		keyCount: agedEntries(read).length,
		measuredAt: new Date(read.readAt).toISOString(),
	};
}

export async function listShowcaseEntries(): Promise<CacheEntry[]> {
	return agedEntries(await showcaseRead());
}

export async function getEntryDetail(key: string): Promise<CacheEntryDetail | null> {
	const r = requireRedis();
	const type = (await r.type(key)) as RedisType;
	if (type === 'none') return null;

	const ttl = await r.ttl(key);
	let value: unknown;

	switch (type) {
		case 'string':
			value = await r.get(key);
			break;
		case 'hash':
			value = await r.hgetall(key);
			break;
		case 'list':
			value = await r.lrange(key, 0, -1);
			break;
		case 'set':
			value = await r.smembers(key);
			break;
		case 'zset': {
			// Return members with scores
			const members = await r.zrange(key, 0, -1, { withScores: true });
			// zrange with withScores returns [member, score, member, score, ...]
			const pairs: Array<{ member: string; score: number }> = [];
			for (let i = 0; i < members.length; i += 2) {
				pairs.push({ member: members[i] as string, score: Number(members[i + 1]) });
			}
			value = pairs;
			break;
		}
		default:
			value = null;
	}

	return { key, type, ttl, value };
}

export function showcaseStats(entries: readonly CacheEntry[]): CacheShowcaseStats {
	const keysByType: Record<string, number> = {};

	for (const entry of entries) {
		keysByType[entry.type] = (keysByType[entry.type] ?? 0) + 1;
	}

	return { keyCount: entries.length, keysByType };
}

export async function getTtlSnapshot(key: string): Promise<TtlSnapshot> {
	const r = requireRedis();
	const ttl = await r.ttl(key);

	return {
		key,
		remainingSeconds: ttl,
		isExpired: ttl === -2,
	};
}

/** Sliding window this demo runs against. Fixed, not caller-chosen — see below. */
export const DEMO_RATE_LIMIT = 10;
export const DEMO_RATE_WINDOW_SECONDS = 10;

/**
 * The rate-limit demo, keyed by the caller's own IP.
 *
 * The bucket key, limit and window are all fixed here, never read from the form
 * body of an anonymous public page: a limiter you can ask to let you through is
 * not one. A caller-chosen identifier means a fresh empty bucket every time, a
 * caller-chosen `limit=999999` never fills, and unbounded identifiers mean
 * unbounded key cardinality in a shared Redis.
 *
 * The demo is just as legible this way — arguably more so, since "your requests
 * are counted against YOUR bucket" is the actual lesson. `SHOWCASE_CACHE_PREFIX`
 * namespaces the keys so this can never collide with a production limiter.
 */
export async function checkRateLimit(ipKey: string): Promise<RateLimitResult> {
	const r = requireRedis();
	const ratelimit = new Ratelimit({
		redis: r,
		limiter: Ratelimit.slidingWindow(DEMO_RATE_LIMIT, `${DEMO_RATE_WINDOW_SECONDS} s`),
		prefix: `${SHOWCASE_CACHE_PREFIX}ratelimit`,
		ephemeralCache,
	});

	const result = await ratelimit.limit(ipKey);

	return {
		allowed: result.success,
		remaining: result.remaining,
		limit: result.limit,
		resetAt: new Date(result.reset).toISOString(),
		windowSeconds: DEMO_RATE_WINDOW_SECONDS,
	};
}
