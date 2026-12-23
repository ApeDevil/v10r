import { describe, expect, it, vi } from 'vitest';

const { CHARGE_ALLOWANCE_SCRIPT, READ_ALLOWANCE_SCRIPT, memoryAllowanceLedger, redisAllowanceLedger, windowsOf } =
	await import('./allowance-ledger.ts');

const DAY = 86_400_000;
const MIDNIGHT = Date.parse('2026-12-20T00:00:00Z');
const counters = [
	{ name: 'client', key: 'c', limit: 2, windowMs: DAY },
	{ name: 'site', key: 's', limit: 3, windowMs: DAY },
];

describe('windowsOf', () => {
	it('aligns a daily window to UTC midnight, so every pool resets at 00:00 UTC', () => {
		const [window] = windowsOf({ counters, now: MIDNIGHT + 5 * 3_600_000 });
		expect(window.resetAt).toBe(MIDNIGHT + DAY);
		expect(window.key).toBe(`c:${MIDNIGHT}`);
	});
});

describe('memoryAllowanceLedger', () => {
	it('charges every counter together, or none of them', async () => {
		const ledger = memoryAllowanceLedger();
		const at = MIDNIGHT + 1000;
		expect(await ledger.charge({ counters, weight: 1, now: at })).toEqual({ charged: true });
		expect(await ledger.charge({ counters, weight: 1, now: at })).toEqual({ charged: true });
		expect(await ledger.charge({ counters, weight: 1, now: at })).toEqual({
			charged: false,
			exhausted: 'client',
			resetAt: MIDNIGHT + DAY,
		});
		const otherClient = [{ ...counters[0], key: 'c2' }, counters[1]];
		expect(await ledger.charge({ counters: otherClient, weight: 1, now: at })).toEqual({ charged: true });
		expect(await ledger.charge({ counters: otherClient, weight: 1, now: at })).toMatchObject({ exhausted: 'site' });
	});

	it('admits again once the window has passed', async () => {
		const ledger = memoryAllowanceLedger();
		for (let i = 0; i < 2; i++) await ledger.charge({ counters, weight: 1, now: MIDNIGHT });
		expect((await ledger.charge({ counters, weight: 1, now: MIDNIGHT })).charged).toBe(false);
		expect((await ledger.charge({ counters, weight: 1, now: MIDNIGHT + DAY })).charged).toBe(true);
	});

	it('refuses a weight larger than what is left, without charging the part that fits', async () => {
		const ledger = memoryAllowanceLedger();
		expect((await ledger.charge({ counters, weight: 3, now: MIDNIGHT })).charged).toBe(false);
		expect((await ledger.charge({ counters, weight: 2, now: MIDNIGHT })).charged).toBe(true);
	});

	it('reads what the current window has used, without charging', async () => {
		const ledger = memoryAllowanceLedger();
		expect(await ledger.used(counters, MIDNIGHT)).toEqual([0, 0]);
		await ledger.charge({ counters, weight: 2, now: MIDNIGHT });
		expect(await ledger.used(counters, MIDNIGHT + 1)).toEqual([2, 2]);
		expect(await ledger.used(counters, MIDNIGHT + 1)).toEqual([2, 2]);
		expect(await ledger.used(counters, MIDNIGHT + DAY)).toEqual([0, 0]);
	});
});

describe('redisAllowanceLedger', () => {
	it('sends one script command with the window keys, limits and reset times', async () => {
		const runner = { eval: vi.fn(async () => 0) };
		const verdict = await redisAllowanceLedger(runner).charge({ counters, weight: 1, now: MIDNIGHT + 1 });
		expect(verdict).toEqual({ charged: true });
		expect(runner.eval).toHaveBeenCalledTimes(1);
		expect(runner.eval).toHaveBeenCalledWith(
			CHARGE_ALLOWANCE_SCRIPT,
			[`c:${MIDNIGHT}`, `s:${MIDNIGHT}`],
			[1, 2, 3, DAY - 1 + 60_000, DAY - 1 + 60_000],
		);
	});

	it('names the counter the script found exhausted', async () => {
		const verdict = await redisAllowanceLedger({ eval: async () => 2 }).charge({ counters, weight: 1, now: MIDNIGHT });
		expect(verdict).toEqual({ charged: false, exhausted: 'site', resetAt: MIDNIGHT + DAY });
	});

	it('treats an answer it cannot read as a failure, never as an admission', async () => {
		for (const answer of [null, 'OK', 7, -1]) {
			await expect(
				redisAllowanceLedger({ eval: async () => answer }).charge({ counters, weight: 1, now: MIDNIGHT }),
			).rejects.toThrow();
		}
	});

	it('reads the window keys in one command and counts a missing key as zero', async () => {
		const runner = { eval: vi.fn(async () => ['2', null]) };
		expect(await redisAllowanceLedger(runner).used(counters, MIDNIGHT + 1)).toEqual([2, 0]);
		expect(runner.eval).toHaveBeenCalledTimes(1);
		expect(runner.eval).toHaveBeenCalledWith(READ_ALLOWANCE_SCRIPT, [`c:${MIDNIGHT}`, `s:${MIDNIGHT}`], []);
	});

	it('sends no command when there is nothing to read', async () => {
		const runner = { eval: vi.fn() };
		expect(await redisAllowanceLedger(runner).used([], MIDNIGHT)).toEqual([]);
		expect(runner.eval).not.toHaveBeenCalled();
	});

	it('treats a usage answer it cannot read as a failure, never as zero', async () => {
		for (const answer of [null, 'OK', ['2'], ['2', 'x'], ['2', '-1']]) {
			await expect(redisAllowanceLedger({ eval: async () => answer }).used(counters, MIDNIGHT)).rejects.toThrow();
		}
	});
});
