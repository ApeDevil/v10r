/**
 * Stale-while-revalidate: answer now, refresh behind.
 *
 * The read path every cached value should use. It resolves in one of four ways and
 * the caller can tell which from `tier` and `stale`:
 *
 *   fresh hit         — inside its TTL, returned as-is.
 *   stale hit         — past TTL, inside the stale window. Returned IMMEDIATELY, with
 *                       a refresh started behind the response. The user's wait is not
 *                       the price of the value being current.
 *   miss              — computed, coalesced so a burst rebuilds once, then stored.
 *   stale-if-error    — the origin failed and a stale value exists. Serving it is
 *                       better than a 500 for anything whose staleness window says so.
 *
 * Equal readers share the shared-tier read as well as the rebuild: a burst on an instance
 * whose memory is cold moves the value across the network once, not once per reader.
 *
 * What must never be read through here: authorization decisions, account security
 * state, balances, or anything a destructive action validates against. A stale
 * permission is a wrong permission, and this module cannot tell the difference — the
 * call site can, which is why the policy lives there.
 *
 * The background refresh goes through `deferAfterResponse` rather than being left as
 * a dangling promise. On Vercel the instance can be frozen the moment the response
 * returns, and a refresh that is silently killed halfway leaves the value stale
 * forever while the logs stay clean.
 */
import { deferAfterResponse } from '#lib/server/platform/index.ts';
import { claimRefresh, coalesce, RECLAIMABLE_AFTER_SECONDS } from './singleflight';
import {
	type CacheHit,
	type CacheKeyParts,
	type CachePolicy,
	type CacheTier,
	cacheKey,
	readLocal,
	readShared,
	writeTiered,
} from './tiered';

export interface CacheRead<T> {
	value: T;
	/** Which tier answered. `origin` means it was computed during this call. */
	tier: CacheTier;
	/** True when the value was served past its TTL. */
	stale: boolean;
	/** Age in seconds; 0 for a freshly computed value. */
	ageSeconds: number;
}

/** A claim held past the TTL would forbid the next refresh the policy asks for. */
function refreshHoldSeconds(policy: CachePolicy): number {
	return Math.max(1, Math.min(RECLAIMABLE_AFTER_SECONDS, Math.floor(policy.ttl)));
}

/** What one walk past local memory found: a stored value, or one computed by this walk. */
type Walk<T> = CacheHit<T> | { value: T; tier: 'origin' };

/**
 * Read a value, computing it when no tier can serve it.
 *
 * `compute` serves everyone who asked, so it takes its time limit and the signal it is handed,
 * never the caller's own: a caller's budget goes in `signal` and ends that caller's wait only.
 */
export async function readThrough<T>(
	policy: CachePolicy,
	parts: CacheKeyParts,
	compute: (signal: AbortSignal) => Promise<T>,
	signal?: AbortSignal,
): Promise<CacheRead<T>> {
	const key = cacheKey(policy, parts);
	const rebuild = (waiting?: AbortSignal) =>
		coalesce(
			key,
			async (abandoned) => {
				const value = await compute(abandoned);
				// Work that swallowed its cancellation may answer with less than it was asked for.
				abandoned.throwIfAborted();
				await writeTiered(policy, key, value);
				return value;
			},
			waiting,
		);

	// Cold. Nobody waits on a lock here — see singleflight's header for why. A throw
	// propagates on purpose: there is no stale value to fall back to, so the caller
	// asked for something that exists nowhere and an error is the only honest answer.
	// Stale-if-error is the branch below — a failing refresh leaves the stale value in
	// place until Redis expiry drops it, and readers keep being served meanwhile.
	const found =
		readLocal<T>(policy, key) ??
		(await coalesce<Walk<T>>(
			`read:${key}`,
			async (abandoned) =>
				(await readShared<T>(policy, key)) ?? { value: await rebuild(abandoned), tier: 'origin' as const },
			signal,
		));

	if (found.tier === 'origin') return { value: found.value, tier: 'origin', stale: false, ageSeconds: 0 };

	if (!found.fresh) {
		// Stale but servable. Refresh behind the response, once per instance and only if this
		// instance wins the claim. A stale local copy first looks at the shared tier: when
		// another instance already refreshed it, adopting that value is the whole refresh.
		deferAfterResponse(`cache:revalidate:${policy.namespace}`, () =>
			coalesce(`revalidate:${key}`, async () => {
				if (found.tier === 'local' && (await readShared<T>(policy, key))?.fresh) return;
				if (!(await claimRefresh(key, refreshHoldSeconds(policy)))) return;
				await rebuild();
			}),
		);
	}
	return { value: found.value, tier: found.tier, stale: !found.fresh, ageSeconds: found.ageSeconds };
}
