import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { type OutageServer, startOutageServer } from '#lib/server/test/outage-server.fixture.ts';

const SHORT_WAIT_MS = 100;
const START = new Date('2026-12-24T10:00:00Z');

let store: OutageServer;
let cache: typeof import('./index');
let limits: typeof import('./client');
const granted: number[] = [];

beforeAll(async () => {
	store = await startOutageServer((_request, response) => {
		response.writeHead(200, { 'content-type': 'application/json' }).end('{"result":null}');
	});
	vi.stubEnv('UPSTASH_REDIS_REST_URL', store.origin);
	vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', 'outage-token');
	vi.resetModules();
	limits = await import('./client');
	cache = await import('./index');
});

afterAll(async () => {
	vi.unstubAllEnvs();
	await store.close();
});

beforeEach(() => {
	const timeout = AbortSignal.timeout.bind(AbortSignal);
	vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => {
		granted.push(ms);
		return timeout(SHORT_WAIT_MS);
	});
	vi.spyOn(console, 'error').mockImplementation(() => {});
	vi.useFakeTimers({ toFake: ['Date'], now: START });
});

afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
	store.recover();
	store.arrivals.length = 0;
	granted.length = 0;
	cache.resumeRedis();
	cache.clearLocalCache();
});

const ping = () => cache.redis?.get('outage:probe');

describe('shared cache outage', () => {
	it.each([
		['reset', 2],
		['overloaded', 1],
		['silent', 1],
	] as const)('%s: one bounded command, then local refusal until a single probe finds it healthy', async (mode, sent) => {
		store.fail(mode);
		await expect(ping()).rejects.toThrow();
		expect(granted).toEqual([limits.REDIS_REQUEST_TIMEOUT_MS]);
		expect(store.arrivals).toHaveLength(sent);

		await expect(ping()).rejects.toBeInstanceOf(cache.RedisSuspendedError);
		expect(store.arrivals).toHaveLength(sent);

		store.recover();
		vi.setSystemTime(START.getTime() + limits.REDIS_SUSPEND_TRANSIENT_MS);
		expect(await ping()).toBeNull();
		expect(await ping()).toBeNull();
		expect(store.arrivals).toHaveLength(sent + 2);
		expect(cache.redisRefusal()).toBeNull();
	});

	it('still answers a cached read from its origin while the shared store is down', async () => {
		store.fail('silent');
		const policy = cache.definePolicy({ namespace: 'outage-read', scope: 'shared', ttl: 60 });
		const read = await cache.readThrough(policy, { id: 'one' }, async () => 'computed');
		expect(read).toMatchObject({ value: 'computed', tier: 'origin' });
		expect(store.arrivals).toHaveLength(1);
	});
});
