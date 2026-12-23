import type { OAuthIssuanceLedger, OAuthIssuanceTaken } from './oauth-issuance-controls.ts';

export interface MemoryOAuthIssuanceLedger extends OAuthIssuanceLedger {
	issued(key: string): number;
	held(key: string, now: number): number;
}

export function memoryOAuthIssuanceLedger(): MemoryOAuthIssuanceLedger {
	const counters = new Map<string, { count: number; expiresAt: number }>();
	const leases = new Map<string, Map<string, number>>();
	const live = (key: string, now: number) => {
		const entry = counters.get(key);
		if (entry && entry.expiresAt <= now) counters.delete(key);
		return counters.get(key);
	};
	const leaseSet = (key: string, now: number) => {
		const set = leases.get(key) ?? new Map<string, number>();
		for (const [member, expiresAt] of set) if (expiresAt <= now) set.delete(member);
		leases.set(key, set);
		return set;
	};
	let clock = 0;

	return {
		async take(take): Promise<OAuthIssuanceTaken> {
			clock = take.now;
			const attempts = live(take.attemptsKey, take.now) ?? { count: 0, expiresAt: take.now + take.attemptsWindowMs };
			attempts.count += 1;
			counters.set(take.attemptsKey, attempts);
			if (attempts.count > take.attemptsLimit) {
				return { outcome: 'throttled', retryAfterMs: attempts.expiresAt - take.now };
			}
			const set = leaseSet(take.leasesKey, take.now);
			const firstFree = set.size > 0 ? Math.min(...set.values()) - take.now : 0;
			if (set.size >= take.concurrentLimit) return { outcome: 'busy', retryAfterMs: firstFree };
			const issued = live(take.issuedKey, take.now)?.count ?? 0;
			if (issued >= take.issuedLimit) return { outcome: 'exhausted', retryAfterMs: 0 };
			if (issued + set.size >= take.issuedLimit) return { outcome: 'busy', retryAfterMs: firstFree };
			set.set(take.member, take.now + take.holdMs);
			return { outcome: 'taken' };
		},
		async settle(settle) {
			leases.get(settle.leasesKey)?.delete(settle.member);
			if (!settle.issued) return;
			const entry = live(settle.issuedKey, clock) ?? { count: 0, expiresAt: clock + settle.issuedExpiresInMs };
			entry.count += 1;
			counters.set(settle.issuedKey, entry);
		},
		issued: (key) => counters.get(key)?.count ?? 0,
		held: (key, now) => leaseSet(key, now).size,
	};
}
