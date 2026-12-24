import { type Challenge, createChallenge, solveChallenge } from 'altcha-lib';
import { deriveKey } from 'altcha-lib/algorithms/pbkdf2';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const HMAC_KEY = 'k'.repeat(32);
const EXPIRY_MS = 5 * 60 * 1000;

function fakeRedis() {
	const values = new Map<string, number>();
	const commands: string[] = [];
	return {
		commands,
		async get(key: string) {
			commands.push('GET');
			return (values.get(key) ?? 0) > Date.now() ? '1' : null;
		},
		async set(key: string, _value: string, options: { ex: number; nx?: boolean }) {
			commands.push('SET');
			if (options.nx && (values.get(key) ?? 0) > Date.now()) return null;
			values.set(key, Date.now() + options.ex * 1000);
			return 'OK';
		},
	};
}

const brokenRedis = {
	async get() {
		throw new Error('ERR max monthly limit exceeded');
	},
	async set() {
		throw new Error('ERR max monthly limit exceeded');
	},
};

async function loadInstance(redis: unknown) {
	vi.resetModules();
	vi.doMock('#lib/server/cache/index.ts', () => ({ redis }));
	vi.doMock('./config', () => ({
		ALTCHA_CHALLENGE_EXPIRY_MS: EXPIRY_MS,
		ALTCHA_HMAC_KEY: HMAC_KEY,
		BOT_DETECTION_MODE: 'live',
	}));
	return import('./altcha');
}

async function solve(challenge: Challenge): Promise<string> {
	const solution = await solveChallenge({ challenge, deriveKey });
	return btoa(JSON.stringify({ challenge, solution }));
}

async function cheapPayload(secret = HMAC_KEY): Promise<string> {
	return solve(
		await createChallenge({
			algorithm: 'PBKDF2/SHA-256',
			cost: 1,
			deriveKey,
			expiresAt: new Date(Date.now() + EXPIRY_MS),
			hmacSignatureSecret: secret,
		}),
	);
}

describe('verifyAltcha', () => {
	beforeEach(() => {
		vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-23T12:00:00Z') });
		vi.spyOn(console, 'error').mockImplementation(() => {});
	});

	afterEach(() => {
		vi.useRealTimers();
		vi.doUnmock('#lib/server/cache/index.ts');
		vi.doUnmock('./config');
		vi.restoreAllMocks();
		vi.resetModules();
	});

	it('issues challenges that expire, before the record of their use does', async () => {
		const { altchaChallengeHandler } = await loadInstance(fakeRedis());
		const { parameters } = await (await altchaChallengeHandler()).json();
		expect(parameters.expiresAt).toBe((Date.now() + EXPIRY_MS) / 1000);
	});

	it('accepts a solved challenge once and refuses its replay, on this instance and on another', async () => {
		const redis = fakeRedis();
		const payload = await cheapPayload();
		const first = await loadInstance(redis);
		expect((await first.verifyAltcha(payload)).allowed).toBe(true);
		expect(await first.verifyAltcha(payload)).toMatchObject({ allowed: false, status: 403 });
		const second = await loadInstance(redis);
		expect(await second.verifyAltcha(payload)).toMatchObject({ allowed: false, status: 403 });
	});

	it('refuses an answer that skipped the search, without claiming its challenge', async () => {
		const redis = fakeRedis();
		const { verifyAltcha } = await loadInstance(redis);
		const { challenge } = JSON.parse(atob(await cheapPayload()));
		const nonce = Buffer.from(challenge.parameters.nonce, 'hex');
		const salt = Buffer.from(challenge.parameters.salt, 'hex');
		for (let counter = 0; ; counter++) {
			const password = Buffer.concat([nonce, Buffer.from([0, 0, 0, counter])]);
			const derivedKey = Buffer.from((await deriveKey(challenge.parameters, salt, password)).derivedKey).toString(
				'hex',
			);
			if (derivedKey.startsWith(challenge.parameters.keyPrefix)) continue;
			const unsearched = btoa(JSON.stringify({ challenge, solution: { counter, derivedKey } }));
			expect(await verifyAltcha(unsearched)).toMatchObject({ allowed: false, status: 403 });
			break;
		}
		expect(redis.commands).toEqual([]);
		expect((await verifyAltcha(await solve(challenge))).allowed).toBe(true);
	});

	it('lets one of several simultaneous submissions of the same solution through', async () => {
		const redis = fakeRedis();
		const payload = await cheapPayload();
		const instances = [await loadInstance(redis), await loadInstance(redis)];
		const decisions = await Promise.all([...instances, ...instances].map((instance) => instance.verifyAltcha(payload)));
		expect(decisions.filter((decision) => decision.allowed)).toHaveLength(1);
	});

	it('spends one Redis command on a first use and none on a replay this instance has seen', async () => {
		const redis = fakeRedis();
		const payload = await cheapPayload();
		const { verifyAltcha } = await loadInstance(redis);
		await verifyAltcha(payload);
		await verifyAltcha(payload);
		expect(redis.commands).toEqual(['SET']);
	});

	it('refuses a solution after its challenge expired, also once the record of its use is gone', async () => {
		const redis = fakeRedis();
		const payload = await cheapPayload();
		const { verifyAltcha } = await loadInstance(redis);
		expect((await verifyAltcha(payload)).allowed).toBe(true);
		vi.setSystemTime(Date.now() + 11 * 60 * 1000);
		expect((await verifyAltcha(payload)).allowed).toBe(false);
	});

	it('refuses a signed challenge that never expires', async () => {
		const redis = fakeRedis();
		const { verifyAltcha } = await loadInstance(redis);
		const endless = await solve(
			await createChallenge({ algorithm: 'PBKDF2/SHA-256', cost: 1, deriveKey, hmacSignatureSecret: HMAC_KEY }),
		);
		expect(await verifyAltcha(endless)).toMatchObject({ allowed: false, status: 403 });
		expect(redis.commands).toEqual([]);
	});

	it('keeps accepting solutions and refusing replays on one instance when Redis fails', async () => {
		const { verifyAltcha } = await loadInstance(brokenRedis);
		const payload = await cheapPayload();
		expect((await verifyAltcha(payload)).allowed).toBe(true);
		expect((await verifyAltcha(payload)).allowed).toBe(false);
	});

	it('refuses a challenge signed with another key or edited, without spending a Redis command on it', async () => {
		const redis = fakeRedis();
		const { verifyAltcha } = await loadInstance(redis);
		expect((await verifyAltcha(await cheapPayload('x'.repeat(32)))).allowed).toBe(false);
		const forged = JSON.parse(atob(await cheapPayload()));
		forged.challenge.parameters.expiresAt += 3600;
		expect((await verifyAltcha(btoa(JSON.stringify(forged)))).allowed).toBe(false);
		expect(redis.commands).toEqual([]);
	});
});
