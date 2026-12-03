/**
 * The Upstash client's self-suspension: an outage-shaped failure makes every later
 * command in the process fail locally, without a network call, until the cool-down
 * passes — so an exhausted free quota costs no further quota and no latency, and every
 * consumer takes its fallback at once. A command error does not suspend.
 */
import type { Requester, UpstashRequest } from '@upstash/redis';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('$app/env/private', () => ({ UPSTASH_REDIS_REST_URL: '', UPSTASH_REDIS_REST_TOKEN: '' }));

const {
	guardRequester,
	REDIS_SUSPEND_QUOTA_MS,
	REDIS_SUSPEND_TRANSIENT_MS,
	RedisSuspendedError,
	redisSuspendedUntil,
	resumeRedis,
	suspensionFor,
} = await import('./client');

afterEach(() => {
	resumeRedis();
	vi.useRealTimers();
	vi.restoreAllMocks();
});

const REQ: UpstashRequest = { body: ['GET', 'k'] };

function innerThat(fail?: unknown): Requester & { calls: number } {
	const inner = {
		calls: 0,
		async request() {
			inner.calls++;
			if (fail !== undefined) throw fail;
			return { result: 'ok' };
		},
	};
	return inner as unknown as Requester & { calls: number };
}

describe('suspensionFor', () => {
	it('suspends long for a quota refusal', () => {
		expect(suspensionFor(new Error('ERR max requests limit exceeded. Limit: 500000, Usage: 500000'))).toBe(
			REDIS_SUSPEND_QUOTA_MS,
		);
		expect(suspensionFor(new Error('ERR max monthly bandwidth limit exceeded'))).toBe(REDIS_SUSPEND_QUOTA_MS);
	});

	it('suspends briefly for an unreachable host', () => {
		expect(suspensionFor(new TypeError('fetch failed'))).toBe(REDIS_SUSPEND_TRANSIENT_MS);
		expect(suspensionFor(new Error('connect ECONNREFUSED 127.0.0.1:443'))).toBe(REDIS_SUSPEND_TRANSIENT_MS);
	});

	it('does not suspend for a command error, even when the command names a quota key', () => {
		expect(
			suspensionFor(
				new Error('WRONGTYPE Operation against a key holding the wrong kind of value, command was: ["incr","quota:x"]'),
			),
		).toBe(0);
	});
});

describe('guardRequester', () => {
	it('passes commands through while healthy', async () => {
		const inner = innerThat();
		const guarded = guardRequester(inner);
		await expect(guarded.request(REQ)).resolves.toEqual({ result: 'ok' });
		expect(redisSuspendedUntil()).toBeNull();
	});

	it('suspends after a quota failure and then refuses without calling Upstash', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		const inner = innerThat(new Error('ERR max requests limit exceeded'));
		const guarded = guardRequester(inner);

		await expect(guarded.request(REQ)).rejects.toThrow('max requests limit exceeded');
		expect(redisSuspendedUntil()).toBeGreaterThan(Date.now());

		await expect(guarded.request(REQ)).rejects.toBeInstanceOf(RedisSuspendedError);
		expect(inner.calls).toBe(1);
	});

	it('probes again once the cool-down has passed', async () => {
		vi.useFakeTimers();
		vi.spyOn(console, 'error').mockImplementation(() => {});
		const failing = innerThat(new TypeError('fetch failed'));
		await expect(guardRequester(failing).request(REQ)).rejects.toThrow('fetch failed');

		vi.advanceTimersByTime(REDIS_SUSPEND_TRANSIENT_MS + 1);
		const healthy = innerThat();
		await expect(guardRequester(healthy).request(REQ)).resolves.toEqual({ result: 'ok' });
		expect(healthy.calls).toBe(1);
	});

	it('leaves the client usable after a command error', async () => {
		const inner = innerThat(new Error('ERR wrong number of arguments'));
		const guarded = guardRequester(inner);
		await expect(guarded.request(REQ)).rejects.toThrow();
		await expect(guarded.request(REQ)).rejects.toThrow('wrong number');
		expect(inner.calls).toBe(2);
	});

	it('forwards the read-your-writes session to the real requester', () => {
		const inner = innerThat();
		const guarded = guardRequester(inner);
		guarded.upstashSyncToken = 'tok';
		expect(inner.upstashSyncToken).toBe('tok');
	});
});
