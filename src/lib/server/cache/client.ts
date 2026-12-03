import { Redis, type RedisConfigNodejs, type Requester } from '@upstash/redis';
import { UPSTASH_REDIS_REST_TOKEN, UPSTASH_REDIS_REST_URL } from '$app/env/private';

/**
 * The Upstash client, or `null` when this deployment has no Redis configured.
 *
 * Nullable on purpose and everywhere: local containers, CI and preview branches run
 * without Upstash, and every consumer has to state what it does then. `rate-limit.ts`
 * falls back to a process-local limiter; the caches degrade to a miss, which is always
 * correct if slower.
 *
 * ## Redis is an accelerator, never a dependency
 *
 * Upstash runs on the free tier. When its monthly quota is spent (a bot crawl did that
 * on 2026-12-03) every command fails until the month rolls over. The app must get
 * slower in that state, not stop. So the client suspends itself: once a command fails
 * for an outage-shaped reason, every later command in this process is refused
 * locally, with `RedisSuspendedError`, for a cool-down period. That costs no network
 * round trip and no quota, and every consumer already handles a rejected command
 * with its fallback. The first command after the cool-down is the probe.
 *
 * A command-level error (`WRONGTYPE`, a bad argument) says nothing about Upstash's
 * health and does not suspend.
 *
 * Split out of `index.ts` so the barrel can re-export the cache modules that need this
 * client without the barrel importing itself through them.
 */

/** Cool-down after a network or server failure: short, it may be a blip. */
export const REDIS_SUSPEND_TRANSIENT_MS = 30_000;
/** Cool-down after a quota refusal: long, the quota will not come back within minutes. */
export const REDIS_SUSPEND_QUOTA_MS = 10 * 60_000;

/** Thrown, without any network call, while the client is suspended. */
export class RedisSuspendedError extends Error {
	readonly retryAt: number;
	constructor(retryAt: number) {
		super(`Upstash Redis suspended in this process until ${new Date(retryAt).toISOString()}`);
		this.name = 'RedisSuspendedError';
		this.retryAt = retryAt;
	}
}

const QUOTA_FAILURE = /limit exceeded|max (?:daily|monthly)|quota|bandwidth|too many requests|\b429\b/i;
const OUTAGE_FAILURE =
	/fetch failed|network|ECONNREFUSED|ECONNRESET|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|socket|timeout|aborted|\b5\d\d\b|unauthorized|\b401\b/i;

/**
 * How long a failure should suspend the client, or 0 when it is a command error.
 * Exported for tests.
 */
export function suspensionFor(err: unknown): number {
	// The SDK appends the failed command (keys, values) to its message; only the
	// server's own words are evidence, or a key named `quota:…` would look like one.
	const raw = err instanceof Error ? `${err.name} ${err.message}` : String(err);
	const text = raw.split(', command was:')[0];
	if (QUOTA_FAILURE.test(text)) return REDIS_SUSPEND_QUOTA_MS;
	// A bare fetch TypeError is the runtime's way of saying the host was unreachable.
	if (err instanceof TypeError || OUTAGE_FAILURE.test(text)) return REDIS_SUSPEND_TRANSIENT_MS;
	return 0;
}

let suspendedUntil = 0;

/** Epoch ms until which this process skips Redis, or `null` when Redis is in use. */
export function redisSuspendedUntil(): number | null {
	return suspendedUntil > Date.now() ? suspendedUntil : null;
}

/** Forget a suspension. Tests and admin recovery. */
export function resumeRedis(): void {
	suspendedUntil = 0;
}

function noteFailure(err: unknown): void {
	const ms = suspensionFor(err);
	if (ms === 0) return;
	const until = Date.now() + ms;
	if (until <= suspendedUntil) return;
	const wasActive = suspendedUntil <= Date.now();
	suspendedUntil = until;
	if (wasActive) {
		const reason = err instanceof Error ? err.message : String(err);
		console.error(
			`[cache] Upstash Redis unavailable (${reason.slice(0, 200)}) — skipping it for ${Math.round(ms / 1000)} s; ` +
				'caches miss, limiters run locally',
		);
	}
}

/** Wrap the SDK's requester so every command, pipelines included, passes the gate. */
export function guardRequester(inner: Requester): Requester {
	return {
		get readYourWrites() {
			return inner.readYourWrites;
		},
		set readYourWrites(value) {
			inner.readYourWrites = value;
		},
		get upstashSyncToken() {
			return inner.upstashSyncToken;
		},
		set upstashSyncToken(value) {
			inner.upstashSyncToken = value;
		},
		async request(req) {
			const retryAt = redisSuspendedUntil();
			if (retryAt !== null) throw new RedisSuspendedError(retryAt);
			try {
				return await inner.request(req);
			} catch (err) {
				noteFailure(err);
				throw err;
			}
		},
	};
}

class GuardedRedis extends Redis {
	constructor(config: RedisConfigNodejs) {
		super(config);
		// Every command method reads `this.client` at call time, so swapping it after
		// construction routes all of them through the gate.
		this.client = guardRequester(this.client);
	}
}

function createRedis(): Redis | null {
	const url = UPSTASH_REDIS_REST_URL;
	const token = UPSTASH_REDIS_REST_TOKEN;
	if (!url || !token) return null;
	// One quick retry, not the SDK's default five backed-off ones: an unreachable
	// Upstash should fall back within a request, not seconds later.
	return new GuardedRedis({ url, token, retry: { retries: 1, backoff: () => 50 } });
}

export const redis: Redis | null = createRedis();
