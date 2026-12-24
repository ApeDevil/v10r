import { redis } from '#lib/server/cache/index.ts';
import { dev } from '$app/env';

export interface AllowanceCounter {
	name: string;
	key: string;
	limit: number;
	windowMs: number;
}

export interface AllowanceCharge {
	counters: readonly AllowanceCounter[];
	weight: number;
	now: number;
}

export type AllowanceVerdict = { charged: true } | { charged: false; exhausted: string; resetAt: number };

export interface AllowanceLedger {
	readonly shared: boolean;
	charge(charge: AllowanceCharge): Promise<AllowanceVerdict>;
}

export interface ReadableAllowanceLedger extends AllowanceLedger {
	used(counters: readonly AllowanceCounter[], now: number): Promise<number[]>;
}

export const CHARGE_ALLOWANCE_SCRIPT = `
local weight = tonumber(ARGV[1])
local count = #KEYS
local used = redis.call('MGET', unpack(KEYS))
for i = 1, count do
  if tonumber(used[i] or '0') + weight > tonumber(ARGV[i + 1]) then return i end
end
for i = 1, count do
  redis.call('INCRBY', KEYS[i], weight)
  if not used[i] then redis.call('PEXPIRE', KEYS[i], ARGV[count + i + 1]) end
end
return 0
`;

export const READ_ALLOWANCE_SCRIPT = `return redis.call('MGET', unpack(KEYS))`;

const EXPIRY_GRACE_MS = 60_000;

export interface ScriptRunner {
	eval(script: string, keys: string[], args: (string | number)[]): Promise<unknown>;
}

export interface ScriptedCounter {
	key: string;
	limit: number;
	expiresInMs: number;
}

/** The first counter that has no room for `weight`, or null once every counter is charged; never a part of them. */
export async function chargeCounters<Counter extends ScriptedCounter>(
	runner: ScriptRunner,
	counters: readonly Counter[],
	weight: number,
): Promise<Counter | null> {
	const refused = await runner.eval(
		CHARGE_ALLOWANCE_SCRIPT,
		counters.map((counter) => counter.key),
		[weight, ...counters.map((counter) => counter.limit), ...counters.map((counter) => counter.expiresInMs)],
	);
	if (typeof refused !== 'number' || !Number.isInteger(refused) || refused < 0 || refused > counters.length) {
		throw new Error(`allowance script answered ${refused}`);
	}
	return refused === 0 ? null : counters[refused - 1];
}

interface AllowanceWindow {
	counter: AllowanceCounter;
	key: string;
	resetAt: number;
}

export function windowsOf({ counters, now }: Pick<AllowanceCharge, 'counters' | 'now'>): AllowanceWindow[] {
	return counters.map((counter) => {
		const startsAt = Math.floor(now / counter.windowMs) * counter.windowMs;
		return { counter, key: `${counter.key}:${startsAt}`, resetAt: startsAt + counter.windowMs };
	});
}

function exhaustedAt(window: AllowanceWindow): AllowanceVerdict {
	return { charged: false, exhausted: window.counter.name, resetAt: window.resetAt };
}

export function redisAllowanceLedger(runner: ScriptRunner): ReadableAllowanceLedger {
	return {
		shared: true,
		async charge(charge) {
			const full = await chargeCounters(
				runner,
				windowsOf(charge).map((window) => ({
					...window,
					limit: window.counter.limit,
					expiresInMs: window.resetAt - charge.now + EXPIRY_GRACE_MS,
				})),
				charge.weight,
			);
			return full ? exhaustedAt(full) : { charged: true };
		},
		async used(counters, now) {
			if (counters.length === 0) return [];
			const keys = windowsOf({ counters, now }).map((window) => window.key);
			const values = await runner.eval(READ_ALLOWANCE_SCRIPT, keys, []);
			const counts = Array.isArray(values) ? values.map((value) => (value === null ? 0 : Number(value))) : [];
			if (counts.length !== keys.length || counts.some((count) => !Number.isInteger(count) || count < 0)) {
				throw new Error(`allowance read answered ${JSON.stringify(values)}`);
			}
			return counts;
		},
	};
}

export function memoryAllowanceLedger(): ReadableAllowanceLedger {
	const used = new Map<string, { count: number; expiresAt: number }>();
	return {
		shared: false,
		async charge(charge) {
			for (const [key, entry] of used) if (entry.expiresAt <= charge.now) used.delete(key);
			const windows = windowsOf(charge);
			const full = windows.find((window) => (used.get(window.key)?.count ?? 0) + charge.weight > window.counter.limit);
			if (full) return exhaustedAt(full);
			for (const window of windows) {
				const count = (used.get(window.key)?.count ?? 0) + charge.weight;
				used.set(window.key, { count, expiresAt: window.resetAt });
			}
			return { charged: true };
		},
		async used(counters, now) {
			return windowsOf({ counters, now }).map((window) => {
				const entry = used.get(window.key);
				return entry && entry.expiresAt > now ? entry.count : 0;
			});
		},
	};
}

let devLedger: ReadableAllowanceLedger | undefined;

export function defaultAllowanceLedger(): ReadableAllowanceLedger | null {
	if (redis) return redisAllowanceLedger(redis);
	if (!dev) return null;
	devLedger ??= memoryAllowanceLedger();
	return devLedger;
}
