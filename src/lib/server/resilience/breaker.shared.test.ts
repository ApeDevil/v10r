import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSharedRedis, type SharedRedis } from '../cache/shared-redis.fixture';

const policy = { name: 'shared', openForSeconds: 60, failureThreshold: 3, failureWindowSeconds: 60 };

let redis: SharedRedis;

async function startInstance() {
	vi.resetModules();
	vi.doMock('#lib/server/cache/index.ts', () => ({ redis }));
	return (await import('./breaker')).defineBreaker(policy);
}

const later = (seconds: number) => vi.setSystemTime(Date.now() + seconds * 1000);

beforeEach(() => {
	vi.useFakeTimers({ now: Date.parse('2026-12-23T12:00:00Z') });
	vi.spyOn(console, 'error').mockImplementation(() => {});
	redis = createSharedRedis();
});

afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
});

describe('breaker shared across instances', () => {
	it('opens for every instance and closes for all of them at the shared expiry', async () => {
		const a = await startInstance();
		const b = await startInstance();
		await a.trip('groq');
		expect(await b.isOpen('groq')).toBe(true);
		later(60);
		expect(await a.isOpen('groq')).toBe(false);
		expect(await b.isOpen('groq')).toBe(false);
	});

	it('adds up failures seen by different instances and logs the count and window that opened it', async () => {
		const a = await startInstance();
		const b = await startInstance();
		await a.recordFailure('groq');
		await b.recordFailure('groq');
		expect(await a.recordFailure('groq')).toBe(true);
		expect(await b.isOpen('groq')).toBe(true);
		expect(console.error).toHaveBeenCalledWith(expect.stringContaining('OPEN for groq — 3 failures in 60s'));
	});

	it('follows a reset made by another instance', async () => {
		const a = await startInstance();
		const b = await startInstance();
		await a.trip('groq');
		await b.reset('groq');
		expect(await a.isOpen('groq')).toBe(false);
	});

	it('stays open here when Redis refused the write but still answers reads', async () => {
		const breaker = await startInstance();
		redis.fail('writes');
		await breaker.trip('groq');
		expect(await breaker.isOpen('groq')).toBe(true);
		later(60);
		expect(await breaker.isOpen('groq')).toBe(false);
	});

	it('gives a failure count its window even when the first failure lost it', async () => {
		const breaker = await startInstance();
		await redis.incr('breaker:shared:groq:failures');
		await breaker.recordFailure('groq');
		later(61);
		expect(await breaker.recordFailure('groq')).toBe(false);
		expect(await breaker.isOpen('groq')).toBe(false);
	});

	it('accepts the fractional or zero back-off a dependency can send', async () => {
		const breaker = await startInstance();
		const other = await startInstance();
		await breaker.trip('groq', 1.5);
		expect(await other.isOpen('groq')).toBe(true);
		await breaker.trip('openai', 0);
		expect(await other.isOpen('openai')).toBe(false);
	});
});
