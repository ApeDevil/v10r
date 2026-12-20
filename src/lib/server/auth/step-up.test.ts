/**
 * Step-up freshness contracts:
 * 1. A stamp makes the gate pass; absence makes it fail.
 * 2. Redis unavailable → dev passes (warn); prod gates on this instance's own
 *    stamps — never passes without a real verification, never locks everyone out.
 * 3. requireStepUp bypasses entirely for users without TOTP enrolled.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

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
		exists: vi.fn(async (key: string) => (store.has(key) ? 1 : 0)),
		del: vi.fn(async (key: string) => (store.delete(key) ? 1 : 0)),
	};
}

describe('step-up freshness', () => {
	it('clearing withdraws freshness from Redis and from this instance', async () => {
		const redis = fakeRedis();
		const { stampStepUp, clearStepUp, isStepUpFresh } = await loadWith({ redis, dev: false });
		await stampStepUp('usr_clear');
		expect(await isStepUpFresh('usr_clear')).toBe(true);
		await clearStepUp('usr_clear');
		expect(redis.del).toHaveBeenCalledWith('stepup:usr_clear');
		expect(await isStepUpFresh('usr_clear')).toBe(false);
	});

	it('clearing without Redis still withdraws the local stamp', async () => {
		const { stampStepUp, clearStepUp, isStepUpFresh } = await loadWith({ redis: null, dev: false });
		await stampStepUp('usr_local');
		await clearStepUp('usr_local');
		expect(await isStepUpFresh('usr_local')).toBe(false);
	});

	it('passes after a stamp and fails without one', async () => {
		const redis = fakeRedis();
		const { stampStepUp, isStepUpFresh } = await loadWith({ redis, dev: false });

		expect(await isStepUpFresh('usr_1')).toBe(false);

		await stampStepUp('usr_1');
		expect(redis.set).toHaveBeenCalledWith('stepup:usr_1', expect.any(Number), { ex: expect.any(Number) });
		expect(await isStepUpFresh('usr_1')).toBe(true);

		expect(await isStepUpFresh('usr_2')).toBe(false);
	});

	it('gates on local stamps in prod when Redis is unconfigured', async () => {
		const { isStepUpFresh, stampStepUp } = await loadWith({ redis: null, dev: false });

		expect(await isStepUpFresh('usr_1')).toBe(false);
		await expect(stampStepUp('usr_1')).resolves.toBeUndefined();
		expect(await isStepUpFresh('usr_1')).toBe(true);
		expect(await isStepUpFresh('usr_2')).toBe(false);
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

		expect(await isStepUpFresh('usr_1')).toBe(false);
		await expect(stampStepUp('usr_1')).resolves.toBeUndefined();
		expect(await isStepUpFresh('usr_1')).toBe(true);
	});

	it('passes through in dev when Redis is unavailable', async () => {
		const { isStepUpFresh } = await loadWith({ redis: null, dev: true });
		expect(await isStepUpFresh('usr_1')).toBe(true);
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

		expect(await requireStepUp({ id: 'usr_1', twoFactorEnabled: false })).toBe(true);
		expect(await requireStepUp({ id: 'usr_1', twoFactorEnabled: null })).toBe(true);
		expect(await requireStepUp({ id: 'usr_1' })).toBe(true);
		expect(redis.exists).not.toHaveBeenCalled();
	});

	it('requires a fresh stamp for enrolled users', async () => {
		const redis = fakeRedis();
		const { requireStepUp, stampStepUp } = await loadWith({ redis, dev: false });

		expect(await requireStepUp({ id: 'usr_1', twoFactorEnabled: true })).toBe(false);

		await stampStepUp('usr_1');
		expect(await requireStepUp({ id: 'usr_1', twoFactorEnabled: true })).toBe(true);
	});
});
