import { describe, expect, it, vi } from 'vitest';

vi.mock('#lib/server/cache/index.ts', () => ({ redis: null }));

const {
	createOAuthIssuanceControls,
	MEASURED_OAUTH_ISSUANCE_LIMITS,
	oauthIssuanceControlsEnabled,
	oauthIssuanceOf,
	redisOAuthIssuanceLedger,
	SETTLE_ISSUANCE_SCRIPT,
	TAKE_ISSUANCE_SCRIPT,
} = await import('./oauth-issuance-controls.ts');
const { memoryOAuthIssuanceLedger } = await import('./oauth-issuance-controls.fixtures.ts');

const LIMITS = {
	issuedPerDay: { registration: 2, authorization: 2 },
	attemptsPerAddressPerHour: 5,
	concurrentAdmissions: 2,
};
const REGISTER = ['/oauth2/register', {}] as const;
const CONSENT = ['/oauth2/consent', { accept: true }] as const;
const DAY = 86_400_000;

function controls(at: { now: number }, overrides: Partial<Parameters<typeof createOAuthIssuanceControls>[0]> = {}) {
	const ledger = memoryOAuthIssuanceLedger();
	return {
		ledger,
		controls: createOAuthIssuanceControls({
			enabled: true,
			limits: LIMITS,
			ledger,
			addressKey: 'test-key',
			now: () => at.now,
			...overrides,
		}),
	};
}

async function issueOnce(c: ReturnType<typeof controls>['controls'], address = '203.0.113.1') {
	const verdict = await c.admit(...REGISTER, address);
	if (!verdict?.admitted) return verdict;
	await c.settle(verdict.lease, true);
	return verdict;
}

describe('which requests are new issuances', () => {
	it('registrations and accepted consents; never sign-in, token, refresh, revocation or a denial', () => {
		expect(oauthIssuanceOf('/oauth2/register', {})).toBe('registration');
		expect(oauthIssuanceOf('/oauth2/create-client', {})).toBe('registration');
		expect(oauthIssuanceOf('/oauth2/consent', { accept: true })).toBe('authorization');
		expect(oauthIssuanceOf('/oauth2/consent', { accept: false })).toBeNull();
		for (const path of ['/oauth2/authorize', '/oauth2/token', '/oauth2/revoke', '/sign-in/email-otp', '/sign-out']) {
			expect(oauthIssuanceOf(path, { accept: true })).toBeNull();
		}
	});
});

describe('off by default', () => {
	it('only the exact setting "on" enables the controls', () => {
		for (const setting of [undefined, '', 'off', 'ON', 'true', '1']) {
			expect(oauthIssuanceControlsEnabled(setting)).toBe(false);
		}
		expect(oauthIssuanceControlsEnabled('on')).toBe(true);
	});

	it('limits stay unmeasured until someone sets them from measured rows', () => {
		expect(MEASURED_OAUTH_ISSUANCE_LIMITS).toBeNull();
	});

	it('while off, no request reaches the store, issuance or not', async () => {
		const store = { eval: vi.fn() };
		const off = createOAuthIssuanceControls({
			enabled: false,
			limits: LIMITS,
			ledger: redisOAuthIssuanceLedger(store),
			addressKey: 'k',
		});
		for (const [path, body] of [REGISTER, CONSENT, ['/oauth2/token', {}] as const]) {
			expect(await off.admit(path, body, '203.0.113.1')).toBeNull();
		}
		expect(store.eval).not.toHaveBeenCalled();
	});
});

describe('fail closed for new issuance only', () => {
	it('refuses with "unavailable" when on without measured limits, without touching the store', async () => {
		const store = { eval: vi.fn() };
		const c = createOAuthIssuanceControls({
			enabled: true,
			limits: null,
			ledger: redisOAuthIssuanceLedger(store),
			addressKey: 'k',
		});
		expect(await c.admit(...REGISTER, null)).toMatchObject({ admitted: false, refusal: { reason: 'unavailable' } });
		expect(store.eval).not.toHaveBeenCalled();
	});

	it('refuses with "unavailable" when there is no shared store, never counting per instance', async () => {
		const c = createOAuthIssuanceControls({ enabled: true, limits: LIMITS, ledger: null, addressKey: 'k' });
		expect(await c.admit(...CONSENT, null)).toMatchObject({
			admitted: false,
			refusal: { issuance: 'authorization', reason: 'unavailable', retryAfterSeconds: 60 },
		});
	});

	it('refuses with "unavailable" when the store fails, and still ignores non-issuance paths', async () => {
		const store = { eval: vi.fn(async () => Promise.reject(new Error('quota exceeded'))) };
		const c = createOAuthIssuanceControls({
			enabled: true,
			limits: LIMITS,
			ledger: redisOAuthIssuanceLedger(store),
			addressKey: 'k',
		});
		expect(await c.admit(...REGISTER, null)).toMatchObject({ admitted: false, refusal: { reason: 'unavailable' } });
		expect(await c.admit('/oauth2/token', {}, null)).toBeNull();
		expect(await c.admit('/oauth2/revoke', {}, null)).toBeNull();
		expect(store.eval).toHaveBeenCalledTimes(1);
	});

	it('a failing settle is logged and swallowed; the lease lapses on its own', async () => {
		const store = {
			eval: vi.fn(async (script: string) => {
				if (script === TAKE_ISSUANCE_SCRIPT) return [0, 0];
				throw new Error('connection reset');
			}),
		};
		const c = createOAuthIssuanceControls({
			enabled: true,
			limits: LIMITS,
			ledger: redisOAuthIssuanceLedger(store),
			addressKey: 'k',
		});
		const verdict = await c.admit(...REGISTER, null);
		expect(verdict?.admitted).toBe(true);
		if (verdict?.admitted) await expect(c.settle(verdict.lease, true)).resolves.toBeUndefined();
	});

	it('rejects an answer the script cannot give', async () => {
		const c = createOAuthIssuanceControls({
			enabled: true,
			limits: LIMITS,
			ledger: redisOAuthIssuanceLedger({ eval: async () => [7, 0] }),
			addressKey: 'k',
		});
		expect(await c.admit(...REGISTER, null)).toMatchObject({ admitted: false, refusal: { reason: 'unavailable' } });
	});
});

describe('only successful issuances draw from the daily count', () => {
	it('failed, denied or replayed attempts settle without counting', async () => {
		const at = { now: Date.UTC(2026, 11, 21, 12) };
		const { controls: c } = controls(at, { limits: { ...LIMITS, attemptsPerAddressPerHour: 100 } });
		for (let i = 0; i < 10; i++) {
			const verdict = await c.admit(...REGISTER, '203.0.113.1');
			expect(verdict?.admitted).toBe(true);
			if (verdict?.admitted) await c.settle(verdict.lease, false);
		}
		expect((await issueOnce(c))?.admitted).toBe(true);
		expect((await issueOnce(c))?.admitted).toBe(true);
		expect(await c.admit(...REGISTER, '203.0.113.1')).toMatchObject({
			admitted: false,
			refusal: { reason: 'exhausted', retryAfterSeconds: 12 * 3600 },
		});
	});

	it('the two issuances count separately', async () => {
		const at = { now: Date.UTC(2026, 11, 21, 12) };
		const { controls: c } = controls(at);
		await issueOnce(c);
		await issueOnce(c);
		const consent = await c.admit(...CONSENT, '203.0.113.1');
		expect(consent?.admitted).toBe(true);
	});

	it('admits again on the next UTC day', async () => {
		const at = { now: Date.UTC(2026, 11, 21, 23, 59) };
		const { controls: c } = controls(at);
		await issueOnce(c);
		await issueOnce(c);
		expect(await c.admit(...REGISTER, '203.0.113.1')).toMatchObject({
			refusal: { reason: 'exhausted', retryAfterSeconds: 60 },
		});
		at.now += 60_000;
		expect((await c.admit(...REGISTER, '203.0.113.9'))?.admitted).toBe(true);
	});
});

describe('the attempt throttle is per address and separate from the daily count', () => {
	it('throttles one address without draining the count, while another address is admitted', async () => {
		const at = { now: Date.UTC(2026, 11, 21, 12, 30) };
		const { controls: c, ledger } = controls(at);
		for (let i = 0; i < 5; i++) {
			const verdict = await c.admit(...REGISTER, '198.51.100.7');
			if (verdict?.admitted) await c.settle(verdict.lease, false);
		}
		expect(await c.admit(...REGISTER, '198.51.100.7')).toMatchObject({
			admitted: false,
			refusal: { reason: 'throttled' },
		});
		const dayKey = `oauth-issuance:issued:registration:${Date.UTC(2026, 11, 21)}`;
		expect(ledger.issued(dayKey)).toBe(0);
		expect((await issueOnce(c, '198.51.100.8'))?.admitted).toBe(true);
		expect(ledger.issued(dayKey)).toBe(1);
	});

	it('keys the throttle by a keyed digest, never the raw address', async () => {
		const take = vi.fn(async () => ({ outcome: 'taken' as const }));
		const c = createOAuthIssuanceControls({
			enabled: true,
			limits: LIMITS,
			ledger: { take, settle: vi.fn() },
			addressKey: 'k',
		});
		await c.admit(...REGISTER, '198.51.100.7');
		const [{ attemptsKey }] = take.mock.calls[0] as unknown as [{ attemptsKey: string }];
		expect(attemptsKey).not.toContain('198.51.100.7');
		expect(attemptsKey).toMatch(/^oauth-issuance:attempts:registration:[0-9a-f]{16}:\d+$/);
	});
});

describe('concurrent admissions are bounded', () => {
	it('refuses "busy" past the concurrency bound and admits once a lease settles', async () => {
		const at = { now: Date.UTC(2026, 11, 21, 12) };
		const { controls: c } = controls(at, {
			limits: { ...LIMITS, issuedPerDay: { registration: 10, authorization: 10 } },
		});
		const first = await c.admit(...REGISTER, 'a');
		const second = await c.admit(...REGISTER, 'b');
		expect(first?.admitted && second?.admitted).toBe(true);
		expect(await c.admit(...REGISTER, 'c')).toMatchObject({ admitted: false, refusal: { reason: 'busy' } });
		if (first?.admitted) await c.settle(first.lease, true);
		expect((await c.admit(...REGISTER, 'c'))?.admitted).toBe(true);
	});

	it('in-flight leases count toward the daily bound, so concurrent successes cannot overshoot it', async () => {
		const at = { now: Date.UTC(2026, 11, 21, 12) };
		const { controls: c } = controls(at, {
			limits: { ...LIMITS, issuedPerDay: { registration: 1, authorization: 1 } },
		});
		const first = await c.admit(...REGISTER, 'a');
		expect(first?.admitted).toBe(true);
		expect(await c.admit(...REGISTER, 'b')).toMatchObject({ admitted: false, refusal: { reason: 'busy' } });
		if (first?.admitted) await c.settle(first.lease, false);
		expect((await c.admit(...REGISTER, 'b'))?.admitted).toBe(true);
	});

	it('a lease that is never settled lapses after its hold', async () => {
		const at = { now: Date.UTC(2026, 11, 21, 12) };
		const { controls: c } = controls(at, {
			limits: { ...LIMITS, concurrentAdmissions: 1, issuedPerDay: { registration: 10, authorization: 10 } },
		});
		expect((await c.admit(...REGISTER, 'a'))?.admitted).toBe(true);
		expect(await c.admit(...REGISTER, 'b')).toMatchObject({ refusal: { reason: 'busy', retryAfterSeconds: 30 } });
		at.now += 30_000;
		expect((await c.admit(...REGISTER, 'b'))?.admitted).toBe(true);
	});
});

describe('the Redis ledger', () => {
	it('runs one script per admission and one per settle, with the keys and bounds it was given', async () => {
		const store = {
			eval: vi.fn(async (script: string) => (script === TAKE_ISSUANCE_SCRIPT ? [0, 0] : 1)),
		};
		const at = Date.UTC(2026, 11, 21, 12);
		const c = createOAuthIssuanceControls({
			enabled: true,
			limits: LIMITS,
			ledger: redisOAuthIssuanceLedger(store),
			addressKey: 'k',
			now: () => at,
		});
		const verdict = await c.admit(...CONSENT, '203.0.113.1');
		if (verdict?.admitted) await c.settle(verdict.lease, true);
		expect(store.eval).toHaveBeenCalledTimes(2);
		const [takeScript, takeKeys, takeArgs] = store.eval.mock.calls[0] as unknown as [string, string[], unknown[]];
		expect(takeScript).toBe(TAKE_ISSUANCE_SCRIPT);
		expect(takeKeys.slice(1)).toEqual([
			'oauth-issuance:leases:authorization',
			`oauth-issuance:issued:authorization:${Date.UTC(2026, 11, 21)}`,
		]);
		expect(takeArgs.slice(2, 5)).toEqual([5, 2, 2]);
		const [settleScript, , settleArgs] = store.eval.mock.calls[1] as unknown as [string, string[], unknown[]];
		expect(settleScript).toBe(SETTLE_ISSUANCE_SCRIPT);
		expect(settleArgs[1]).toBe('1');
		expect(settleArgs[2]).toBe(DAY / 2 + 60_000);
	});
});
