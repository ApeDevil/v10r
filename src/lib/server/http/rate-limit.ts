import { type Duration, Ratelimit } from '@upstash/ratelimit';
import { redis } from '#lib/server/cache/index.ts';
import { describeFailure } from '#lib/server/errors/index.ts';
import { dev } from '$app/env';

export interface Limiter {
	limit(id: string): Promise<{ success: boolean; reset: number }>;
	/** Read the remaining quota WITHOUT consuming a slot. */
	peek(id: string): Promise<{ remaining: number; reset: number }>;
}

const passthrough: Limiter = {
	async limit() {
		return { success: true, reset: 0 };
	},
	async peek() {
		return { remaining: Number.POSITIVE_INFINITY, reset: 0 };
	},
};

/**
 * What a limiter does when Upstash is SLOW (not down).
 *
 * The SDK's own `timeout` allows the request on expiry, so a latency spike
 * silently disables every limiter at once — and latency, not refusal, is the
 * realistic failure under load. But blanket fail-closed is worse than the bug
 * it fixes: it converts an Upstash blip into a total sign-in outage.
 *
 * So it is opt-in, and reserved for the buckets where the keyspace is small
 * enough that unlimited attempts actually break something — a 6-digit TOTP, or
 * someone else's inbox. Broad per-IP buckets stay open and just log loudly.
 * A slow answer is a blip, so 'closed' costs a few refusals, never an outage:
 * a real outage arrives as an error and takes the `onError` path.
 */
export type TimeoutPolicy = 'open' | 'closed';

/**
 * What a limiter does when Upstash is UNAVAILABLE — unreachable, out of quota,
 * suspended by the client after either (`cache/client.ts`), or unconfigured.
 *
 *   'local' — count in this process instead. Weaker than the shared bucket (each
 *             serverless instance counts on its own), but it still bounds every
 *             caller, costs nothing, and never refuses everyone. The default.
 *   'open'  — do not count at all. Only for work that is already best-effort and
 *             off the response path, where even a local count protects nothing.
 *
 * There is deliberately no 'closed'. Refusing everyone turned an exhausted free
 * quota into a site-wide sign-in, cron and MCP outage on 2026-12-03; Upstash is
 * an accelerator here, and losing it may cost precision, never availability.
 */
export type FailurePolicy = 'open' | 'local';

export interface LimiterOptions {
	/** Applied when Upstash is slow but reachable. Default 'open'. */
	onTimeout?: TimeoutPolicy;
	/** Applied when Upstash is unconfigured or unavailable. Default 'local'. */
	onError?: FailurePolicy;
}

/** Deadline the policy is applied at. */
const TIMEOUT_DECISION_MS = 1000;
/** Outer net, above the decision deadline, so a hung call still unwinds. */
const TIMEOUT_NET_MS = 2000;
/** Keys one local limiter remembers; the oldest is forgotten first. Bounds memory under a crawl. */
export const LOCAL_LIMITER_MAX_KEYS = 10_000;

const DURATION_UNITS_MS: Record<string, number> = { ms: 1, s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000 };

/** `'1 m'`, `'60 s'`, `'1m'` → milliseconds, in the grammar `@upstash/ratelimit` accepts. */
export function durationMs(window: Duration): number {
	const match = /^(\d+)\s?(ms|s|m|h|d)$/.exec(String(window).trim());
	if (!match) throw new Error(`[rate-limit] unreadable window: ${window}`);
	return Number(match[1]) * DURATION_UNITS_MS[match[2]];
}

/**
 * A sliding-log limiter held in process memory — the fallback when Upstash is
 * unavailable. Same `max` per `window` as the shared bucket, counted per instance.
 */
export function createLocalLimiter(max: number, window: Duration): Limiter {
	const windowMs = durationMs(window);
	const hits = new Map<string, number[]>();

	function recent(id: string, now: number): number[] {
		const log = (hits.get(id) ?? []).filter((at) => now - at < windowMs);
		// Re-insert so the key moves to the young end of the eviction order.
		hits.delete(id);
		if (log.length > 0) hits.set(id, log);
		return log;
	}

	return {
		async limit(id: string) {
			const now = Date.now();
			const log = recent(id, now);
			if (log.length >= max) return { success: false, reset: log[0] + windowMs };
			log.push(now);
			hits.set(id, log);
			while (hits.size > LOCAL_LIMITER_MAX_KEYS) {
				const oldest = hits.keys().next();
				if (oldest.done) break;
				hits.delete(oldest.value);
			}
			return { success: true, reset: log[0] + windowMs };
		},
		async peek(id: string) {
			const now = Date.now();
			const log = recent(id, now);
			return { remaining: Math.max(0, max - log.length), reset: log.length > 0 ? log[0] + windowMs : now };
		},
	};
}

export function createLimiter(
	prefix: string,
	max: number,
	window: Duration,
	options: TimeoutPolicy | LimiterOptions = {},
): Limiter {
	// The string form is the original signature, kept because it reads well at
	// the sites that opt into 'closed'.
	const { onTimeout = 'open', onError = 'local' } = typeof options === 'string' ? { onTimeout: options } : options;
	const fallback = onError === 'local' ? createLocalLimiter(max, window) : passthrough;

	if (!redis) {
		if (dev) {
			console.warn(`[rate-limit] Redis unavailable — rate limiting DISABLED for ${prefix}`);
			return passthrough;
		}
		console.error(
			`[rate-limit] Redis unavailable — ${onError === 'local' ? 'counting in process memory' : 'NOT enforcing'} ${prefix}`,
		);
		return fallback;
	}
	const ratelimit = new Ratelimit({
		redis,
		limiter: Ratelimit.slidingWindow(max, window),
		prefix,
		// Outer net only. The SDK allows the request when ITS timeout fires, which
		// is indistinguishable from a genuine allow at the call site — so the
		// decision-relevant deadline is the race below, and this sits above it
		// purely so a hung promise cannot eat the whole function budget.
		timeout: TIMEOUT_NET_MS,
	});

	let warnedFallback = 0;
	function noteFallback(err: unknown): void {
		// One line per limiter per minute, not one per request: during a quota outage
		// every request lands here, and the log is the first thing that drowns.
		if (Date.now() - warnedFallback < 60_000) return;
		warnedFallback = Date.now();
		console.error(
			`[rate-limit] Redis unavailable for ${prefix} — ${onError === 'local' ? 'counting locally' : 'not enforcing'} ${describeFailure(err)}`,
		);
	}

	let warnedSlow = 0;
	/** The same once-a-minute rule for a slow answer: under load every request can be slow. */
	function noteSlow(line: string): void {
		if (Date.now() - warnedSlow < 60_000) return;
		warnedSlow = Date.now();
		console.error(line);
	}

	// Wrap so a HARD Redis failure at runtime (quota spent, ECONNREFUSED, or the
	// client's own suspension) falls back instead of throwing and 500-ing.
	return {
		async limit(id: string) {
			try {
				// Race explicitly rather than trusting the SDK's timeout: we need to
				// KNOW a timeout happened to apply the policy, and the SDK reports it
				// as a successful allow.
				const timedOut = Symbol('timeout');
				const raced = await Promise.race([
					ratelimit.limit(id),
					new Promise<typeof timedOut>((resolve) => setTimeout(() => resolve(timedOut), TIMEOUT_DECISION_MS)),
				]);

				if (raced === timedOut) {
					noteSlow(
						`[rate-limit] Upstash slow for ${prefix} — reason=timeout policy=${onTimeout}. ` +
							`Limiting is ${onTimeout === 'closed' ? 'DENYING' : 'NOT enforced'} for this request.`,
					);
					return onTimeout === 'closed' ? { success: false, reset: Date.now() + 60_000 } : { success: true, reset: 0 };
				}

				return { success: raced.success, reset: raced.reset };
			} catch (err) {
				noteFallback(err);
				return fallback.limit(id);
			}
		},
		async peek(id: string) {
			try {
				// getRemaining has no SDK-level timeout (unlike limit) — bound it the
				// same way, and honour the same policy. peek() is the read half of the
				// per-email limiter, so leaving it fail-open would quietly undo that
				// bucket's 'closed' opt-in.
				const result = await Promise.race([
					ratelimit.getRemaining(id),
					new Promise<null>((resolve) => setTimeout(() => resolve(null), TIMEOUT_DECISION_MS)),
				]);
				if (result === null) {
					noteSlow(`[rate-limit] Upstash slow for ${prefix} (peek) — reason=timeout policy=${onTimeout}.`);
					return onTimeout === 'closed' ? { remaining: 0, reset: Date.now() + 60_000 } : { remaining: max, reset: 0 };
				}
				return { remaining: result.remaining, reset: result.reset };
			} catch (err) {
				noteFallback(err);
				return onError === 'local' ? fallback.peek(id) : { remaining: max, reset: 0 };
			}
		},
	};
}

/**
 * True when the request is a top-level browser navigation — i.e. the response
 * will be rendered as the page. Sec-Fetch-Dest is authoritative on all modern
 * browsers; fall back to Accept sniffing for clients that omit it.
 */
export function isDocumentRequest(headers: Headers): boolean {
	const dest = headers.get('sec-fetch-dest');
	if (dest) return dest === 'document';
	return headers.get('accept')?.includes('text/html') ?? false;
}

export function rateLimitResponse(reset: number, message = 'Too many requests. Please wait a moment.'): Response {
	return Response.json(
		{ error: { code: 'rate_limited', message } },
		{
			status: 429,
			headers: { 'Retry-After': String(Math.ceil((reset - Date.now()) / 1000)) },
		},
	);
}
