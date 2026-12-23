/**
 * Circuit breaker — stop asking a dependency that has already said no.
 *
 * The cost of a failing dependency is rarely the failures. It is that every request
 * still pays the full timeout to discover the same answer, so one unhealthy provider
 * makes every request slow rather than some requests fail. A breaker converts that
 * into an immediate, cheap refusal and gives the dependency room to recover instead
 * of holding it under load while it tries.
 *
 * Two ways to open, and the difference matters:
 *
 *   `trip()` — the dependency TOLD us to back off. A 429 with `Retry-After` is not a
 *   signal to be inferred from a threshold; it is an instruction, and honouring it
 *   immediately is both faster and politer than counting to five first.
 *
 *   `recordFailure()` — we inferred it. Failures are counted inside a window, and the
 *   breaker opens when the count reaches the threshold. The window is what stops a
 *   slow drip of unrelated errors over an hour from ever adding up to an outage.
 *
 * ## State lives in Redis, and mirrors in memory
 *
 * On serverless there is no single process to hold breaker state: every cold instance
 * would independently re-discover that a provider is down, which is exactly the
 * hammering the breaker exists to prevent. So the record is shared.
 *
 * The in-process `Map` is written FIRST and read as the fallback, because the failure
 * mode of the alternative is silent: a Redis write that fails after the dependency
 * refused us would leave the breaker closed and the retry storm intact. On a Redis
 * READ failure this falls through to memory rather than reporting "closed" — when the
 * shared record is unreadable, the safe assumption is that the dependency is still
 * struggling, since a wrongly-open breaker costs one fallback and a wrongly-closed one
 * costs the outage it was meant to stop.
 *
 * A Redis failure is logged once per policy and operation per minute per instance
 * (`logRepeatedFailure`): during an outage every guarded call fails the same way, and a
 * line per call would be a second bill exactly when the first one is already running.
 *
 * ## No half-open state
 *
 * The first caller after `retryAt` IS the probe: the breaker simply closes and lets
 * traffic through, and one more failure reopens it, because opening keeps the failure count
 * alive for one window past `retryAt`. A true half-open — admit exactly
 * one request and hold the rest — needs a second lock and another round trip to
 * coordinate, and would buy nothing here: a handful of simultaneous probes costs a
 * handful of failed calls, and that is cheaper than the coordination it replaces.
 * This is the same trade `singleflight.ts` makes when it refuses to let a cold caller
 * wait on a lock.
 */
import { redis } from '#lib/server/cache/index.ts';
import { describeFailure, logRepeatedFailure } from '#lib/server/errors/index.ts';

export interface BreakerPolicy {
	/** Key namespace, and the prefix on every log line. One per dependency class. */
	name: string;
	/** How long the breaker stays open once tripped. */
	openForSeconds: number;
	/** Failures within `failureWindowSeconds` before the breaker opens itself. */
	failureThreshold: number;
	/**
	 * Window the failures are counted in.
	 *
	 * Without it the count is cumulative and every dependency eventually trips — one
	 * failure an hour for a day is a healthy dependency, not a broken one.
	 */
	failureWindowSeconds: number;
}

export interface BreakerState {
	open: boolean;
	/** Epoch ms the breaker admits traffic again, or `null` when it is closed. */
	retryAt: number | null;
}

export interface Breaker {
	readonly name: string;
	state(subject: string): Promise<BreakerState>;
	isOpen(subject: string): Promise<boolean>;
	/** Open it now — for a dependency that asked us to stop. Non-blocking on Redis failure. */
	trip(subject: string, openForSeconds?: number): Promise<void>;
	/** Count one failure. Resolves `true` when this failure is the one that opened the breaker. */
	recordFailure(subject: string): Promise<boolean>;
	/** Clear the failure count. Does NOT close an open breaker — only its expiry does that. */
	recordSuccess(subject: string): Promise<void>;
	/** Forget everything about `subject`. Admin recovery and tests. */
	reset(subject: string): Promise<void>;
}

/**
 * Open-until times, by `${name}:${subject}`. Answers when Redis cannot, and also when Redis
 * answers "closed" about an opening it never stored (`shared: false`).
 */
const openUntil = new Map<string, { retryAt: number; shared: boolean }>();
/** Failure counts, by `${name}:${subject}`, with their own window expiry. */
const failures = new Map<string, { count: number; expiresAt: number }>();

/** Drop the in-process fallback state. Test cleanup only — a no-op against Redis. */
export function resetBreakers(): void {
	openUntil.clear();
	failures.clear();
}

export function defineBreaker(policy: BreakerPolicy): Breaker {
	const openKey = (subject: string) => `breaker:${policy.name}:${subject}`;
	const failKey = (subject: string) => `breaker:${policy.name}:${subject}:failures`;
	const localKey = (subject: string) => `${policy.name}:${subject}`;

	function localState(subject: string, onlyUnshared: boolean): BreakerState {
		const mirror = openUntil.get(localKey(subject));
		if (mirror && Date.now() >= mirror.retryAt) openUntil.delete(localKey(subject));
		else if (mirror && !(onlyUnshared && mirror.shared)) return { open: true, retryAt: mirror.retryAt };
		return { open: false, retryAt: null };
	}

	async function open(subject: string, openForSeconds: number): Promise<void> {
		const retryAt = Date.now() + openForSeconds * 1000;
		const mirror = { retryAt, shared: false };
		openUntil.set(localKey(subject), mirror);
		if (!redis) return;
		try {
			await redis.set(openKey(subject), retryAt, { ex: Math.max(1, Math.ceil(openForSeconds)) });
			mirror.shared = true;
		} catch (err) {
			logRepeatedFailure(
				`resilience:breaker:${policy.name}:open`,
				() => `[resilience:breaker] ${policy.name} could not record open state for ${subject} ${describeFailure(err)}`,
			);
		}
	}

	async function keepFailures(subject: string): Promise<void> {
		const seconds = policy.openForSeconds + policy.failureWindowSeconds;
		const local = failures.get(localKey(subject));
		if (local) local.expiresAt = Date.now() + seconds * 1000;
		if (!redis) return;
		await redis
			.expire(failKey(subject), Math.ceil(seconds))
			.catch((err: unknown) =>
				logRepeatedFailure(
					`resilience:breaker:${policy.name}:keep`,
					() => `[resilience:breaker] ${policy.name} could not keep failures for ${subject} ${describeFailure(err)}`,
				),
			);
	}

	async function readState(subject: string): Promise<BreakerState> {
		if (redis) {
			try {
				const retryAt = await redis.get<number>(openKey(subject));
				// The shared record is authoritative in BOTH directions for an opening it holds or
				// held: a missing key means another instance reset it or the expiry lapsed. An
				// opening Redis refused to store is only known here, so the mirror keeps it.
				if (retryAt && Date.now() < retryAt) return { open: true, retryAt };
				return localState(subject, true);
			} catch (err) {
				logRepeatedFailure(
					`resilience:breaker:${policy.name}:read`,
					() => `[resilience:breaker] ${policy.name} could not read state for ${subject} ${describeFailure(err)}`,
				);
			}
		}
		return localState(subject, false);
	}

	return {
		name: policy.name,

		state: readState,

		async isOpen(subject) {
			return (await readState(subject)).open;
		},

		async trip(subject, openForSeconds = policy.openForSeconds) {
			await open(subject, openForSeconds);
		},

		async recordFailure(subject) {
			const window = policy.failureWindowSeconds;
			let count: number;

			if (redis) {
				try {
					// NX: only a count without a window gets one. Refreshing it on every failure
					// would make a steady trickle look like a burst, and an INCR whose EXPIRE was
					// lost would count forever.
					[count] = await redis.pipeline().incr(failKey(subject)).expire(failKey(subject), window, 'NX').exec();
				} catch (err) {
					logRepeatedFailure(
						`resilience:breaker:${policy.name}:count`,
						() => `[resilience:breaker] ${policy.name} could not count failure for ${subject} ${describeFailure(err)}`,
					);
					count = countLocally(localKey(subject), window);
				}
			} else {
				count = countLocally(localKey(subject), window);
			}

			if (count < policy.failureThreshold) return false;
			console.error(
				`[resilience:breaker] ${policy.name} OPEN for ${subject} — ` +
					`${count} failures in ${window}s, backing off for ${policy.openForSeconds}s.`,
			);
			await open(subject, policy.openForSeconds);
			await keepFailures(subject);
			return true;
		},

		async recordSuccess(subject) {
			failures.delete(localKey(subject));
			if (!redis) return;
			try {
				await redis.del(failKey(subject));
			} catch (err) {
				logRepeatedFailure(
					`resilience:breaker:${policy.name}:clear`,
					() => `[resilience:breaker] ${policy.name} could not clear failures for ${subject} ${describeFailure(err)}`,
				);
			}
		},

		async reset(subject) {
			openUntil.delete(localKey(subject));
			failures.delete(localKey(subject));
			if (!redis) return;
			try {
				await redis.del(openKey(subject));
				await redis.del(failKey(subject));
			} catch (err) {
				logRepeatedFailure(
					`resilience:breaker:${policy.name}:reset`,
					() => `[resilience:breaker] ${policy.name} could not reset for ${subject} ${describeFailure(err)}`,
				);
			}
		},
	};
}

function countLocally(key: string, windowSeconds: number): number {
	const now = Date.now();
	const existing = failures.get(key);
	if (!existing || now >= existing.expiresAt) {
		failures.set(key, { count: 1, expiresAt: now + windowSeconds * 1000 });
		return 1;
	}
	existing.count++;
	return existing.count;
}
