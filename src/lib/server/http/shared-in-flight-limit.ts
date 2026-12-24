/**
 * The shared form of the in-flight limit: leases in one Redis sorted set, taken atomically by
 * script, released on leave or at expiry. It refuses whenever the shared state cannot be read;
 * why, and where it is used: docs/blueprint/abuse/resource-entitlement.md § Shared in-flight limits.
 */
import { randomUUID } from 'node:crypto';
import { redis } from '#lib/server/cache/index.ts';
import { describeFailure, logRepeatedFailure } from '#lib/server/errors/index.ts';
import { dev } from '$app/env';

export type SharedInFlightAdmission =
	| { admitted: true; leave(): Promise<void> }
	| { admitted: false; reason: 'full' | 'unavailable'; retryAfterMs: number };

export interface SharedInFlightLimit {
	tryEnter(weight?: number): Promise<SharedInFlightAdmission>;
}

export interface LeaseTake {
	key: string;
	member: string;
	weight: number;
	capacity: number;
	now: number;
	expiresAt: number;
}

export interface LeaseTaken {
	taken: boolean;
	held: number;
	nextExpiry: number | null;
}

export interface LeaseLedger {
	readonly shared: boolean;
	take(lease: LeaseTake): Promise<LeaseTaken>;
	give(key: string, member: string): Promise<void>;
}

export const TAKE_LEASE_SCRIPT = `
local now = tonumber(ARGV[1])
local weight = tonumber(ARGV[2])
local capacity = tonumber(ARGV[3])
redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', now)
local leases = redis.call('ZRANGE', KEYS[1], 0, -1, 'WITHSCORES')
local held = 0
for i = 1, #leases, 2 do
  if leases[i] ~= ARGV[5] then held = held + tonumber(string.match(leases[i], ':(%d+)$')) end
end
local nextExpiry = -1
if #leases > 0 then nextExpiry = tonumber(leases[2]) end
if held + weight > capacity then return {0, held, nextExpiry} end
local lastExpiry = tonumber(ARGV[4])
if #leases > 0 then lastExpiry = math.max(lastExpiry, tonumber(leases[#leases])) end
redis.call('ZADD', KEYS[1], ARGV[4], ARGV[5])
redis.call('PEXPIREAT', KEYS[1], lastExpiry)
return {1, held + weight, nextExpiry}
`;

export interface ScriptStore {
	eval(script: string, keys: string[], args: (string | number)[]): Promise<unknown>;
	zrem(key: string, member: string): Promise<unknown>;
}

export function redisLeaseLedger(store: ScriptStore): LeaseLedger {
	return {
		shared: true,
		async take({ key, member, weight, capacity, now, expiresAt }) {
			const [taken, held, next] = (await store.eval(
				TAKE_LEASE_SCRIPT,
				[key],
				[now, weight, capacity, expiresAt, member],
			)) as [number, number, number];
			return { taken: Number(taken) === 1, held: Number(held), nextExpiry: Number(next) < 0 ? null : Number(next) };
		},
		async give(key, member) {
			await store.zrem(key, member);
		},
	};
}

function weightOf(member: string): number {
	return Number(/:(\d+)$/.exec(member)?.[1] ?? 0);
}

/** The script's steps for one process only: development without Redis, and tests. */
export function memoryLeaseLedger(): LeaseLedger {
	const sets = new Map<string, Map<string, number>>();
	return {
		shared: false,
		async take({ key, member, weight, capacity, now, expiresAt }) {
			const leases = sets.get(key) ?? new Map<string, number>();
			for (const [held, at] of leases) if (at <= now) leases.delete(held);
			const held = [...leases.keys()].reduce((sum, m) => sum + weightOf(m), 0);
			const nextExpiry = leases.size > 0 ? Math.min(...leases.values()) : null;
			if (held + weight > capacity) return { taken: false, held, nextExpiry };
			leases.set(member, expiresAt);
			sets.set(key, leases);
			return { taken: true, held: held + weight, nextExpiry };
		},
		async give(key, member) {
			sets.get(key)?.delete(member);
		},
	};
}

const UNAVAILABLE_RETRY_MS = 60_000;

function defaultLedger(): LeaseLedger | null {
	if (redis) return redisLeaseLedger(redis);
	return dev ? memoryLeaseLedger() : null;
}

export interface SharedInFlightOptions {
	key: string;
	capacity: number;
	/** At least the longest the operation can run, so a running operation never loses its lease. */
	holdMs: number;
	ledger?: LeaseLedger | null;
	now?: () => number;
}

export function createSharedInFlightLimit({
	key,
	capacity,
	holdMs,
	ledger = defaultLedger(),
	now = Date.now,
}: SharedInFlightOptions): SharedInFlightLimit {
	if (ledger && !ledger.shared) console.warn(`[shared-in-flight] no Redis — ${key} is bounded in this process only`);
	return {
		async tryEnter(weight = 1) {
			const units = Math.max(1, Math.ceil(weight));
			if (!ledger) return { admitted: false, reason: 'unavailable', retryAfterMs: UNAVAILABLE_RETRY_MS };
			const at = now();
			const member = `${randomUUID()}:${units}`;
			let taken: LeaseTaken;
			try {
				taken = await ledger.take({ key, member, weight: units, capacity, now: at, expiresAt: at + holdMs });
			} catch (err) {
				logRepeatedFailure(
					`shared-in-flight:${key}`,
					() => `[shared-in-flight] ${key} cannot be read — refusing ${describeFailure(err)}`,
				);
				return { admitted: false, reason: 'unavailable', retryAfterMs: UNAVAILABLE_RETRY_MS };
			}
			if (!taken.taken) {
				return { admitted: false, reason: 'full', retryAfterMs: Math.max(0, (taken.nextExpiry ?? at + holdMs) - at) };
			}
			let left = false;
			return {
				admitted: true,
				async leave() {
					if (left) return;
					left = true;
					try {
						await ledger.give(key, member);
					} catch (err) {
						logRepeatedFailure(
							`shared-in-flight:${key}:leave`,
							() => `[shared-in-flight] ${key} lease kept until it expires ${describeFailure(err)}`,
						);
					}
				},
			};
		},
	};
}
