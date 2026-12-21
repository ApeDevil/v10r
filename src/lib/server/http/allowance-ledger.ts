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

export const CHARGE_ALLOWANCE_SCRIPT = `
local weight = tonumber(ARGV[1])
local count = #KEYS
for i = 1, count do
  local used = tonumber(redis.call('GET', KEYS[i]) or '0')
  if used + weight > tonumber(ARGV[i + 1]) then return i end
end
for i = 1, count do
  redis.call('INCRBY', KEYS[i], weight)
  redis.call('PEXPIRE', KEYS[i], ARGV[count + i + 1])
end
return 0
`;

const EXPIRY_GRACE_MS = 60_000;

export interface ScriptRunner {
	eval(script: string, keys: string[], args: (string | number)[]): Promise<unknown>;
}

interface AllowanceWindow {
	counter: AllowanceCounter;
	key: string;
	resetAt: number;
}

export function windowsOf({ counters, now }: AllowanceCharge): AllowanceWindow[] {
	return counters.map((counter) => {
		const startsAt = Math.floor(now / counter.windowMs) * counter.windowMs;
		return { counter, key: `${counter.key}:${startsAt}`, resetAt: startsAt + counter.windowMs };
	});
}

function exhaustedAt(window: AllowanceWindow): AllowanceVerdict {
	return { charged: false, exhausted: window.counter.name, resetAt: window.resetAt };
}

export function redisAllowanceLedger(runner: ScriptRunner): AllowanceLedger {
	return {
		shared: true,
		async charge(charge) {
			const windows = windowsOf(charge);
			const refused = await runner.eval(
				CHARGE_ALLOWANCE_SCRIPT,
				windows.map((window) => window.key),
				[
					charge.weight,
					...windows.map((window) => window.counter.limit),
					...windows.map((window) => window.resetAt - charge.now + EXPIRY_GRACE_MS),
				],
			);
			if (typeof refused !== 'number' || !Number.isInteger(refused) || refused < 0 || refused > windows.length) {
				throw new Error(`allowance script answered ${refused}`);
			}
			return refused === 0 ? { charged: true } : exhaustedAt(windows[refused - 1]);
		},
	};
}

export function memoryAllowanceLedger(): AllowanceLedger {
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
	};
}

export function defaultAllowanceLedger(): AllowanceLedger | null {
	if (redis) return redisAllowanceLedger(redis);
	return dev ? memoryAllowanceLedger() : null;
}
