import { describe, expect, it, vi } from 'vitest';

vi.mock('$app/env', () => ({ building: false, dev: false }));
vi.mock('#lib/server/cache/index.ts', () => ({ redis: null }));

import {
	createSharedInFlightLimit,
	type LeaseLedger,
	memoryLeaseLedger,
	redisLeaseLedger,
	TAKE_LEASE_SCRIPT,
} from './shared-in-flight-limit.ts';

const HOLD_MS = 90_000;

function instances(count: number, ledger: LeaseLedger, capacity: number, now = () => 1_000) {
	return Array.from({ length: count }, () =>
		createSharedInFlightLimit({ key: 'k', capacity, holdMs: HOLD_MS, ledger, now }),
	);
}

function failing(): LeaseLedger {
	return {
		shared: true,
		take: async () => {
			throw new Error('ERR max requests limit exceeded');
		},
		give: async () => {
			throw new Error('ERR max requests limit exceeded');
		},
	};
}

describe('createSharedInFlightLimit', () => {
	it('admits no more than the capacity across instances entering at once', async () => {
		const pool = instances(8, memoryLeaseLedger(), 3);
		const admissions = await Promise.all(pool.flatMap((limit) => [limit.tryEnter(), limit.tryEnter()]));
		expect(admissions.filter((a) => a.admitted)).toHaveLength(3);
		expect(admissions.filter((a) => !a.admitted && a.reason === 'full')).toHaveLength(13);
	});

	it('counts weights, not entries', async () => {
		const [limit] = instances(1, memoryLeaseLedger(), 5);
		expect((await limit.tryEnter(3)).admitted).toBe(true);
		expect((await limit.tryEnter(3)).admitted).toBe(false);
		expect((await limit.tryEnter(2)).admitted).toBe(true);
		expect((await limit.tryEnter(1)).admitted).toBe(false);
	});

	it('gives the capacity back when the work leaves, once', async () => {
		const [a, b] = instances(2, memoryLeaseLedger(), 2);
		const first = await a.tryEnter();
		const second = await b.tryEnter();
		if (!first.admitted || !second.admitted) throw new Error('expected both admitted');
		await first.leave();
		await first.leave();
		const third = await a.tryEnter();
		expect(third.admitted).toBe(true);
		expect((await b.tryEnter()).admitted).toBe(false);
	});

	it('releases a lease whose holder never left once it expires, and says when', async () => {
		let at = 1_000;
		const [limit] = instances(1, memoryLeaseLedger(), 1, () => at);
		expect((await limit.tryEnter()).admitted).toBe(true);
		const refused = await limit.tryEnter();
		expect(refused).toEqual({ admitted: false, reason: 'full', retryAfterMs: HOLD_MS });
		at += HOLD_MS;
		expect((await limit.tryEnter()).admitted).toBe(true);
	});

	it('refuses, never counts locally, when the shared state fails or is missing', async () => {
		const [down] = instances(1, failing(), 10);
		expect(await down.tryEnter()).toEqual({ admitted: false, reason: 'unavailable', retryAfterMs: 60_000 });
		const missing = createSharedInFlightLimit({ key: 'k', capacity: 10, holdMs: HOLD_MS, ledger: null });
		expect((await missing.tryEnter()).admitted).toBe(false);
	});

	it('keeps a lease it could not give back until it expires, without throwing', async () => {
		const ledger = memoryLeaseLedger();
		const [limit] = instances(1, { ...ledger, give: failing().give }, 1);
		const admission = await limit.tryEnter();
		if (!admission.admitted) throw new Error('expected admitted');
		await expect(admission.leave()).resolves.toBeUndefined();
		expect((await limit.tryEnter()).admitted).toBe(false);
	});
});

describe('redisLeaseLedger', () => {
	it('takes a lease in one script and gives it back by its member', async () => {
		const evalCall = vi.fn(async () => [1, 2, -1]);
		const zrem = vi.fn(async () => 1);
		const ledger = redisLeaseLedger({ eval: evalCall, zrem });
		const taken = await ledger.take({ key: 'k', member: 'id:2', weight: 2, capacity: 3, now: 5, expiresAt: 95 });
		expect(taken).toEqual({ taken: true, held: 2, nextExpiry: null });
		expect(evalCall).toHaveBeenCalledWith(TAKE_LEASE_SCRIPT, ['k'], [5, 2, 3, 95, 'id:2']);
		await ledger.give('k', 'id:2');
		expect(zrem).toHaveBeenCalledWith('k', 'id:2');
	});

	it('reads a refusal and the next expiry', async () => {
		const ledger = redisLeaseLedger({ eval: async () => ['0', '3', '1797175040294'], zrem: async () => 0 });
		expect(await ledger.take({ key: 'k', member: 'm:1', weight: 1, capacity: 3, now: 0, expiresAt: 1 })).toEqual({
			taken: false,
			held: 3,
			nextExpiry: 1797175040294,
		});
	});
});
