/**
 * The daily token budgets' Redis shape and behaviour. The charge is ONE pipelined round trip
 * (INCRBY + EXPIRE for the account and for the site) — it runs on the answer path, between the
 * last token and `finish` — and the gate is one MGET. A reservation is one pipelined round trip
 * that charges before the call and refuses past either cap. Redis and `$app/env` are mocked;
 * nothing leaves the process.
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
		chain,
		redis: {
			mget: vi.fn(async (...keys: string[]) => keys.map((k) => counts.get(k) ?? null)),
			pipeline: vi.fn(() => chain),
		},
	};
});

vi.mock('$app/env', () => ({ dev: false }));
vi.mock('#lib/server/cache/index.ts', () => ({ redis: fake.redis }));

const { chargeTokens, checkUserBudget, clearLocalSpend, reserveTokens } = await import('./budget');
const { DAILY_TOKEN_CAP, SITE_DAILY_TOKEN_CAP } = await import('./config');

const today = new Date().toISOString().slice(0, 10);
const userKey = (id: string) => `ai:budget:${id}:${today}`;
const siteKey = `ai:budget-site:${today}`;

beforeEach(() => {
	vi.clearAllMocks();
	fake.counts.clear();
	clearLocalSpend();
});

describe('chargeTokens', () => {
	it('charges the account and the site with one pipelined round trip', async () => {
		await chargeTokens('user-1', 150);

		expect(fake.redis.pipeline).toHaveBeenCalledTimes(1);
		expect(fake.chain.incrby).toHaveBeenCalledWith(userKey('user-1'), 150);
		expect(fake.chain.incrby).toHaveBeenCalledWith(siteKey, 150);
		expect(fake.chain.expire).toHaveBeenCalledWith(userKey('user-1'), 25 * 60 * 60);
		expect(fake.chain.expire).toHaveBeenCalledWith(siteKey, 25 * 60 * 60);
		expect(fake.chain.exec).toHaveBeenCalledTimes(1);
	});

	it('spends no round trip on a zero charge', async () => {
		await chargeTokens('user-1', 0);
		expect(fake.redis.pipeline).not.toHaveBeenCalled();
	});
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

		it("admits required work on this instance's own count, which still binds", async () => {
			expect((await reserveTokens('user-1', DAILY_TOKEN_CAP)).admitted).toBe(true);
			fake.chain.exec.mockRejectedValueOnce(new Error('ERR max requests limit exceeded'));
			expect((await reserveTokens('user-1', 1)).admitted).toBe(false);
		});
	});
});

describe('without Redis', () => {
	it("gates on this instance's own count when the MGET fails, instead of refusing everyone", async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		vi.spyOn(console, 'warn').mockImplementation(() => {});
		fake.redis.mget.mockRejectedValue(new Error('ERR max requests limit exceeded'));
		fake.chain.exec.mockRejectedValueOnce(new Error('ERR max requests limit exceeded'));

		expect((await checkUserBudget('user-2')).allowed).toBe(true);
		await expect(chargeTokens('user-2', DAILY_TOKEN_CAP)).resolves.toBeUndefined();
		expect((await checkUserBudget('user-2')).allowed).toBe(false);
		expect((await checkUserBudget('user-3')).allowed).toBe(true);
		fake.redis.mget.mockReset();
	});
});
