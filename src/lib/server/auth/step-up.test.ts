import { afterEach, describe, expect, it, vi } from 'vitest';
import { STEPUP_TTL } from './config';

afterEach(() => {
	vi.resetModules();
	vi.clearAllMocks();
});

async function loadWith(opts: { redis: unknown; dev: boolean }) {
	vi.doMock('#lib/server/cache/index.ts', () => ({ redis: opts.redis }));
	vi.doMock('$app/env', () => ({ dev: opts.dev, building: false, browser: false }));
	return import('./step-up');
}

function fakeRedis(store = new Map<string, unknown>()) {
	return {
		store,
		set: vi.fn(async (key: string, value: unknown) => {
			store.set(key, value);
			return 'OK';
		}),
		exists: vi.fn(async (...keys: string[]) => keys.filter((key) => store.has(key)).length),
	};
}

describe('step-up freshness', () => {
	it('passes after a stamp and fails without one', async () => {
		const redis = fakeRedis();
		const { stampStepUp, isStepUpFresh } = await loadWith({ redis, dev: false });

		expect(await isStepUpFresh('ses_1')).toBe(false);

		await stampStepUp('ses_1');
		expect(redis.set).toHaveBeenCalledWith('stepup:session:ses_1', expect.any(Number), { ex: expect.any(Number) });
		expect(await isStepUpFresh('ses_1')).toBe(true);

		expect(await isStepUpFresh('ses_2')).toBe(false);
	});

	it('gates on local stamps in prod when Redis is unconfigured', async () => {
		const { isStepUpFresh, stampStepUp } = await loadWith({ redis: null, dev: false });

		expect(await isStepUpFresh('ses_1')).toBe(false);
		await expect(stampStepUp('ses_1')).resolves.toBeUndefined();
		expect(await isStepUpFresh('ses_1')).toBe(true);
		expect(await isStepUpFresh('ses_2')).toBe(false);
	});

	it('gates on local stamps when Redis fails at runtime, without throwing', async () => {
		const down = {
			set: vi.fn(async () => {
				throw new Error('ERR max requests limit exceeded');
			}),
			exists: vi.fn(async () => {
				throw new Error('ERR max requests limit exceeded');
			}),
		};
		const { isStepUpFresh, stampStepUp } = await loadWith({ redis: down, dev: false });

		expect(await isStepUpFresh('ses_1')).toBe(false);
		await expect(stampStepUp('ses_1')).resolves.toBeUndefined();
		expect(await isStepUpFresh('ses_1')).toBe(true);
	});

	it('passes through in dev when Redis is unavailable', async () => {
		const { isStepUpFresh } = await loadWith({ redis: null, dev: true });
		expect(await isStepUpFresh('ses_1')).toBe(true);
	});
});

describe('twoFactorVerifyLimitKey', () => {
	it('keys on the pending user id when known (defeats IP rotation)', async () => {
		const { twoFactorVerifyLimitKey } = await loadWith({ redis: fakeRedis(), dev: false });
		expect(twoFactorVerifyLimitKey('usr_1', '1.2.3.4')).toBe('usr_1');
		expect(twoFactorVerifyLimitKey('usr_1', '9.9.9.9')).toBe('usr_1');
		expect(twoFactorVerifyLimitKey('usr_2', '1.2.3.4')).toBe('usr_2');
	});

	it('falls back to client IP, then a constant, when no user is resolved', async () => {
		const { twoFactorVerifyLimitKey } = await loadWith({ redis: fakeRedis(), dev: false });
		expect(twoFactorVerifyLimitKey(null, '1.2.3.4')).toBe('1.2.3.4');
		expect(twoFactorVerifyLimitKey(undefined, null)).toBe('anon');
	});
});

describe('requireStepUp', () => {
	it('bypasses the gate for users without TOTP enrolled', async () => {
		const redis = fakeRedis();
		const { requireStepUp } = await loadWith({ redis, dev: false });

		expect(await requireStepUp({ id: 'usr_1', twoFactorEnabled: false }, 'ses_1')).toBe(true);
		expect(await requireStepUp({ id: 'usr_1', twoFactorEnabled: null }, 'ses_1')).toBe(true);
		expect(await requireStepUp({ id: 'usr_1' }, 'ses_1')).toBe(true);
		expect(redis.exists).not.toHaveBeenCalled();
	});

	it('requires a fresh stamp for enrolled users', async () => {
		const redis = fakeRedis();
		const { requireStepUp, stampStepUp } = await loadWith({ redis, dev: false });

		expect(await requireStepUp({ id: 'usr_1', twoFactorEnabled: true }, 'ses_1')).toBe(false);

		await stampStepUp('ses_1');
		expect(await requireStepUp({ id: 'usr_1', twoFactorEnabled: true }, 'ses_1')).toBe(true);
	});
});

describe('proof is bound to the session it was made on', () => {
	it("a second factor verified on one session leaves the account's other sessions unverified", async () => {
		const { stampStepUp, isStepUpFresh, isSessionFreshlyAuthenticated, requireStepUp } = await loadWith({
			redis: fakeRedis(),
			dev: false,
		});
		await stampStepUp('ses_phone');
		expect(await isStepUpFresh('ses_phone')).toBe(true);
		expect(await isStepUpFresh('ses_laptop')).toBe(false);
		expect(await isSessionFreshlyAuthenticated('ses_laptop')).toBe(false);
		expect(await requireStepUp({ id: 'usr_1', twoFactorEnabled: true }, 'ses_laptop')).toBe(false);
	});

	it('counts interactive sign-ins that created the session; a session minted any other way proves nothing', async () => {
		const { recordAuthentication, isSessionFreshlyAuthenticated, isStepUpFresh } = await loadWith({
			redis: fakeRedis(),
			dev: false,
		});
		await recordAuthentication('/magic-link/verify', 'ses_signed_in', true);
		expect(await isSessionFreshlyAuthenticated('ses_signed_in')).toBe(true);
		expect(await isStepUpFresh('ses_signed_in')).toBe(false);

		await recordAuthentication('/passkey/verify-authentication', 'ses_existing', false);
		await recordAuthentication(undefined, 'ses_device', true);
		await recordAuthentication('/issue-device-sign-in-session', 'ses_device', true);
		await recordAuthentication('/get-session', 'ses_device', true);
		expect(await isSessionFreshlyAuthenticated('ses_existing')).toBe(false);
		expect(await isSessionFreshlyAuthenticated('ses_device')).toBe(false);

		await recordAuthentication('/two-factor/verify-totp', 'ses_existing', false);
		expect(await isStepUpFresh('ses_existing')).toBe(true);
		expect(await isSessionFreshlyAuthenticated('ses_existing')).toBe(true);
	});

	it('a stale proof no longer counts', async () => {
		vi.useFakeTimers();
		try {
			const { recordAuthentication, isSessionFreshlyAuthenticated } = await loadWith({ redis: null, dev: false });
			await recordAuthentication('/callback/:id', 'ses_1', true);
			expect(await isSessionFreshlyAuthenticated('ses_1')).toBe(true);
			vi.advanceTimersByTime(STEPUP_TTL * 1000 + 1);
			expect(await isSessionFreshlyAuthenticated('ses_1')).toBe(false);
		} finally {
			vi.useRealTimers();
		}
	});

	it("without its freshness store, fresh authentication rests on this instance's own proofs, even in dev", async () => {
		for (const dev of [true, false]) {
			const { recordAuthentication, isSessionFreshlyAuthenticated } = await loadWith({ redis: null, dev });
			expect(await isSessionFreshlyAuthenticated('ses_1')).toBe(false);
			await recordAuthentication('/sign-in/email-otp', 'ses_1', true);
			expect(await isSessionFreshlyAuthenticated('ses_1')).toBe(true);
			expect(await isSessionFreshlyAuthenticated('ses_2')).toBe(false);
			vi.resetModules();
		}

		const down = {
			set: vi.fn(async () => {
				throw new Error('ERR max requests limit exceeded');
			}),
			exists: vi.fn(async () => {
				throw new Error('ERR max requests limit exceeded');
			}),
		};
		const { stampStepUp, isSessionFreshlyAuthenticated } = await loadWith({ redis: down, dev: false });
		expect(await isSessionFreshlyAuthenticated('ses_1')).toBe(false);
		await stampStepUp('ses_1');
		expect(await isSessionFreshlyAuthenticated('ses_1')).toBe(true);
		expect(await isSessionFreshlyAuthenticated('ses_2')).toBe(false);
	});
});
