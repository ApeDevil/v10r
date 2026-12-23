/**
 * The breaker while its shared record is unreachable: every guarded call still reads and counts
 * (the in-process mirror answers), and the Redis failure is logged once per operation per minute,
 * not once per call. Redis is a stub that always throws; nothing leaves the process.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('#lib/server/cache/index.ts', () => {
	const fail = async () => {
		throw new Error('ERR max requests limit exceeded');
	};
	const chain: Record<string, () => unknown> = { incr: () => chain, expire: () => chain, exec: fail };
	return { redis: { get: fail, set: fail, del: fail, pipeline: () => chain } };
});

const { defineBreaker, resetBreakers } = await import('./breaker');

afterEach(() => resetBreakers());

describe('breaker during a Redis outage', () => {
	it('keeps working on the local mirror and logs each failing operation once', async () => {
		const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
		const breaker = defineBreaker({
			name: 'outage',
			openForSeconds: 60,
			failureThreshold: 1_000,
			failureWindowSeconds: 60,
		});

		for (let i = 0; i < 300; i++) {
			expect(await breaker.isOpen('groq')).toBe(false);
			await breaker.recordFailure('groq');
			await breaker.recordSuccess('groq');
		}

		// read, count, clear: three channels, one line each.
		expect(errors).toHaveBeenCalledTimes(3);
		errors.mockRestore();
	});
});
