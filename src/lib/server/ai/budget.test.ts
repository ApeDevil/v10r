/**
 * The daily token budgets' Redis shape and behaviour. A reservation is ONE pipelined round trip
 * (INCRBY + EXPIRE for the account and for the site) that charges before the call and refuses
 * past either cap; the door's early check is one MGET. Redis and `$app/env` are mocked; nothing
 * leaves the process.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const fake = vi.hoisted(() => {
	/** Counters the fake pipeline keeps, so reservations see each other's charges. */
	const counts = new Map<string, number>();
	const ops: Array<() => unknown> = [];
	const chain = {
		incrby: vi.fn((key: string, n: number) => {
			ops.push(() => {
				const v = (counts.get(key) ?? 0) + n;
				counts.set(key, v);
				return v;
			});
			return chain;
		}),
		decrby: vi.fn((key: string, n: number) => {
			ops.push(() => {
				const v = (counts.get(key) ?? 0) - n;
				counts.set(key, v);
				return v;
			});
			return chain;
		}),
		expire: vi.fn(() => {
			ops.push(() => 1);
			return chain;
		}),
		exec: vi.fn(async () => ops.splice(0).map((op) => op())),
	};
	return {
		counts,
		ops,
		chain,
		redis: {
			mget: vi.fn(async (...keys: string[]) => keys.map((k) => counts.get(k) ?? null)),
			get: vi.fn(async (key: string) => counts.get(key) ?? null),
			pipeline: vi.fn(() => chain),
		},
	};
});

vi.mock('$app/env', () => ({ dev: false }));
vi.mock('#lib/server/cache/index.ts', () => ({ redis: fake.redis }));

const { checkUserBudget, clearLocalSpend, readSiteSpend, reserveTokens } = await import('./budget');
const { DAILY_TOKEN_CAP, OUTAGE_INSTANCE_TOKEN_CAP, SITE_DAILY_TOKEN_CAP } = await import('./config');

const today = new Date().toISOString().slice(0, 10);
const userKey = (id: string) => `ai:budget:${id}:${today}`;
const siteKey = `ai:budget-site:${today}`;

beforeEach(() => {
	vi.clearAllMocks();
	fake.counts.clear();
	clearLocalSpend();
});

describe('checkUserBudget', () => {
	it('allows under the cap and denies at it, from one MGET', async () => {
		fake.counts.set(userKey('user-1'), DAILY_TOKEN_CAP - 1);
		expect((await checkUserBudget('user-1')).allowed).toBe(true);
		fake.counts.set(userKey('user-1'), DAILY_TOKEN_CAP);
		expect((await checkUserBudget('user-1')).allowed).toBe(false);
		expect(fake.redis.mget).toHaveBeenCalledTimes(2);
	});

	it('denies everyone once the site has spent its day', async () => {
		fake.counts.set(siteKey, SITE_DAILY_TOKEN_CAP);
		const decision = await checkUserBudget('fresh-user');
		expect(decision.allowed).toBe(false);
		expect(!decision.allowed && decision.reason).toMatch(/site/);
	});
});

describe('reserveTokens', () => {
	it('charges the estimate before the call and settles to the actual usage', async () => {
		const admission = await reserveTokens('user-1', 1_000);
		expect(admission.admitted).toBe(true);
		expect(fake.counts.get(userKey('user-1'))).toBe(1_000);
		expect(fake.counts.get(siteKey)).toBe(1_000);

		if (admission.admitted) await admission.reservation.settle(400);
		expect(fake.counts.get(userKey('user-1'))).toBe(400);
		expect(fake.counts.get(siteKey)).toBe(400);
	});

	it('keeps the estimate when the provider reports no usage', async () => {
		const admission = await reserveTokens('user-1', 500);
		if (admission.admitted) await admission.reservation.settle(undefined);
		expect(fake.counts.get(userKey('user-1'))).toBe(500);
	});

	it('refuses a reservation that would pass the cap, and takes its charge back', async () => {
		fake.counts.set(userKey('user-1'), DAILY_TOKEN_CAP - 100);
		const admission = await reserveTokens('user-1', 101);
		expect(admission.admitted).toBe(false);
		expect(fake.counts.get(userKey('user-1'))).toBe(DAILY_TOKEN_CAP - 100);
		expect(fake.counts.get(siteKey)).toBe(0);
	});

	it('lets parallel reservations through only up to the cap', async () => {
		const each = DAILY_TOKEN_CAP / 4;
		const admissions = await Promise.all(Array.from({ length: 10 }, () => reserveTokens('user-1', each)));
		expect(admissions.filter((a) => a.admitted)).toHaveLength(4);
		expect(fake.counts.get(userKey('user-1'))).toBe(DAILY_TOKEN_CAP);
	});

	it('bounds every account together by the site cap', async () => {
		fake.counts.set(siteKey, SITE_DAILY_TOKEN_CAP - 10);
		const admission = await reserveTokens('fresh-user', 11);
		expect(admission.admitted).toBe(false);
		expect(!admission.admitted && admission.decision.reason).toMatch(/site/);
	});

	describe('when Redis fails', () => {
		beforeEach(() => {
			vi.spyOn(console, 'error').mockImplementation(() => {});
			vi.spyOn(console, 'warn').mockImplementation(() => {});
			fake.chain.exec.mockRejectedValueOnce(new Error('ERR max requests limit exceeded'));
		});

		it('refuses optional work rather than gate it on one instance', async () => {
			const admission = await reserveTokens('user-1', 10, { optional: true });
			expect(admission.admitted).toBe(false);
			expect(!admission.admitted && admission.decision.retryAfterMs).toBe(60_000);
		});

		it("admits required work on this instance's own count, up to the outage allowance", async () => {
			expect(OUTAGE_INSTANCE_TOKEN_CAP).toBeLessThan(DAILY_TOKEN_CAP);
			expect((await reserveTokens('user-1', OUTAGE_INSTANCE_TOKEN_CAP)).admitted).toBe(true);
			// The allowance is the instance's, not the account's: another account is refused too.
			fake.chain.exec.mockRejectedValueOnce(new Error('ERR max requests limit exceeded'));
			const other = await reserveTokens('user-2', 1);
			expect(other.admitted).toBe(false);
			expect(!other.admitted && other.decision.reason).toMatch(/site/);
		});

		it('refuses every one of a parallel burst of optional work', async () => {
			// One failure is queued already; the other nine reservations fail the same way.
			for (let i = 0; i < 9; i++) fake.chain.exec.mockRejectedValueOnce(new Error('ERR max requests limit exceeded'));
			const admissions = await Promise.all(
				Array.from({ length: 10 }, () => reserveTokens('user-1', 10, { optional: true })),
			);
			expect(admissions.some((a) => a.admitted)).toBe(false);
		});
	});
});

describe('readSiteSpend', () => {
	it('reads the shared site count, one GET', async () => {
		fake.counts.set(siteKey, 500);
		expect(await readSiteSpend()).toBe(500);
		expect(fake.redis.get).toHaveBeenCalledTimes(1);
	});

	it('throws when the shared count cannot be read, never reads it as zero', async () => {
		fake.redis.get.mockRejectedValueOnce(new Error('ERR max requests limit exceeded'));
		await expect(readSiteSpend()).rejects.toThrow('max requests');
	});
});

describe('without Redis', () => {
	it("gates on this instance's own count when the MGET fails, instead of refusing everyone", async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		vi.spyOn(console, 'warn').mockImplementation(() => {});
		fake.redis.mget.mockRejectedValue(new Error('ERR max requests limit exceeded'));

		expect((await checkUserBudget('user-2')).allowed).toBe(true);
		fake.redis.mget.mockReset();
	});
});

/**
 * What an instance admits while Redis fails must reach the shared
 * counts before shared admission resumes, or an account spends its outage allowance on top of
 * its whole shared cap.
 */
describe('after an outage', () => {
	/** One round trip that fails before Redis applies any of it. */
	const failNextRoundTrip = () =>
		fake.chain.exec.mockImplementationOnce(async () => {
			fake.ops.splice(0);
			throw new Error('ERR max requests limit exceeded');
		});

	beforeEach(() => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		vi.spyOn(console, 'warn').mockImplementation(() => {});
	});

	it('counts outage spend in the shared totals before admitting anything after recovery', async () => {
		failNextRoundTrip();
		expect((await reserveTokens('user-1', 50_000)).admitted).toBe(true);
		expect(fake.counts.get(userKey('user-1'))).toBeUndefined();

		// Redis is back: 50,000 local + 100,000 shared would pass the 100,000 account cap.
		const after = await reserveTokens('user-1', DAILY_TOKEN_CAP);
		expect(after.admitted).toBe(false);
		expect(!after.admitted && after.decision.reason).not.toMatch(/site/);
		expect(fake.counts.get(userKey('user-1'))).toBe(50_000);
		expect(fake.counts.get(siteKey)).toBe(50_000);

		// The rest of the cap is still there, and no more.
		expect((await reserveTokens('user-1', 50_000)).admitted).toBe(true);
		expect((await reserveTokens('user-1', 1)).admitted).toBe(false);
		expect(fake.counts.get(userKey('user-1'))).toBe(DAILY_TOKEN_CAP);
	});

	it("adds another account's outage spend to the site total once, on whoever's reservation comes first", async () => {
		failNextRoundTrip();
		expect((await reserveTokens('user-1', 30_000)).admitted).toBe(true);
		failNextRoundTrip();
		expect((await reserveTokens('user-2', 20_000)).admitted).toBe(true);

		await Promise.all([reserveTokens('user-3', 100), reserveTokens('user-3', 100)]);
		expect(fake.counts.get(userKey('user-1'))).toBe(30_000);
		expect(fake.counts.get(userKey('user-2'))).toBe(20_000);
		expect(fake.counts.get(siteKey)).toBe(50_200);

		await reserveTokens('user-1', 100);
		expect(fake.counts.get(userKey('user-1'))).toBe(30_100);
		expect(fake.counts.get(siteKey)).toBe(50_300);
	});

	it('keeps the amount through a reconciliation that fails, and adds it once when one succeeds', async () => {
		failNextRoundTrip();
		await reserveTokens('user-1', 10_000);
		failNextRoundTrip();
		expect((await reserveTokens('user-1', 10, { optional: true })).admitted).toBe(false);
		expect(fake.counts.get(userKey('user-1'))).toBeUndefined();

		await reserveTokens('user-1', 10);
		await reserveTokens('user-1', 10);
		expect(fake.counts.get(userKey('user-1'))).toBe(10_020);
	});

	it('carries outage settlements and settlements Redis refused', async () => {
		failNextRoundTrip();
		const outage = await reserveTokens('user-1', 10_000);
		if (outage.admitted) await outage.reservation.settle(4_000);

		const shared = await reserveTokens('user-2', 1_000);
		expect(fake.counts.get(userKey('user-1'))).toBe(4_000);
		failNextRoundTrip();
		if (shared.admitted) await shared.reservation.settle(3_000);
		expect(fake.counts.get(userKey('user-2'))).toBe(1_000);

		await reserveTokens('user-3', 1);
		expect(fake.counts.get(userKey('user-2'))).toBe(3_000);
		expect(fake.counts.get(siteKey)).toBe(4_000 + 3_000 + 1);
	});

	it('never refunds: an outage reservation settled below its estimate is not taken off the shared totals', async () => {
		const shared = await reserveTokens('user-1', 1_000);
		failNextRoundTrip();
		if (shared.admitted) await shared.reservation.settle(200);
		await reserveTokens('user-2', 1);
		expect(fake.counts.get(userKey('user-1'))).toBe(1_000);
	});

	it("drops an earlier day's outage spend: it gates nothing once the day is over", async () => {
		vi.useFakeTimers({ toFake: ['Date'] });
		try {
			vi.setSystemTime(new Date('2026-12-06T23:59:00Z'));
			failNextRoundTrip();
			await reserveTokens('user-1', 10_000);
			vi.setSystemTime(new Date('2026-12-07T00:01:00Z'));
			await reserveTokens('user-1', 10);
			expect(fake.counts.get('ai:budget:user-1:2026-12-06')).toBeUndefined();
			expect(fake.counts.get('ai:budget:user-1:2026-12-07')).toBe(10);
		} finally {
			vi.useRealTimers();
		}
	});

	it("lets the door's early check see outage spend that has not reached Redis yet", async () => {
		failNextRoundTrip();
		await reserveTokens('user-1', 40_000);
		fake.counts.set(userKey('user-1'), 60_000);
		expect((await checkUserBudget('user-1')).allowed).toBe(false);
	});
});
