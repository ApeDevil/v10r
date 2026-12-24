import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSharedRedis, type SharedRedis, startCacheInstance } from './shared-redis.fixture';

let redis: SharedRedis;

beforeEach(() => {
	vi.useFakeTimers({ now: Date.parse('2026-12-23T12:00:00Z') });
	vi.spyOn(console, 'error').mockImplementation(() => {});
	redis = createSharedRedis();
});

afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
});

const later = (seconds: number) => vi.setSystemTime(Date.now() + seconds * 1000);

async function warmFleet(size: number, ttl = 60, staleFor = 3600) {
	const instances: Awaited<ReturnType<typeof startCacheInstance>>[] = [];
	for (let i = 0; i < size; i++) instances.push(await startCacheInstance(redis));
	const policy = instances[0].definePolicy({ namespace: 'feed', ttl, staleFor, scope: 'shared', jitter: 0 });
	const origin = { version: 1, calls: 0, down: false };
	const compute = async () => {
		origin.calls++;
		if (origin.down) throw new Error('origin down');
		return `v${origin.version}`;
	};
	const read = (i: number) => instances[i].readThrough(policy, { id: 'latest' }, compute);
	for (let i = 0; i < size; i++) await read(i);
	expect(origin.calls).toBe(1);
	return { instances, origin, read, ttl };
}

describe('one stale key across instances', () => {
	it('adopts the refresh another instance already stored instead of repeating it', async () => {
		const { instances, origin, read, ttl } = await warmFleet(4);
		origin.version = 2;
		later(ttl + 1);

		for (const [i, instance] of instances.entries()) {
			expect(await read(i)).toMatchObject({ value: 'v1', stale: true });
			await instance.settleTail();
			later(instance.RECLAIMABLE_AFTER_SECONDS / 3);
		}

		expect(origin.calls).toBe(2);
		for (const i of instances.keys()) {
			expect(await read(i)).toMatchObject({ value: 'v2', tier: 'local', stale: false });
		}
	});

	it('sends the Redis commands of one refresh for a burst of stale readers, not one per reader', async () => {
		const { instances, origin, read, ttl } = await warmFleet(1);
		later(ttl + 1);
		const before = redis.commands.length;

		const burst = await Promise.all(Array.from({ length: 50 }, () => read(0)));
		await instances[0].settleTail();

		expect(burst.every((one) => one.stale)).toBe(true);
		expect(origin.calls).toBe(2);
		expect(redis.commands.slice(before)).toEqual(['mget', 'set', 'set']);
	});

	it('refreshes a policy whose ttl is shorter than the claim hold once per ttl', async () => {
		const { instances, origin, read } = await warmFleet(1, 10, 10);
		for (let cycle = 0; cycle < 3; cycle++) {
			later(11);
			origin.version++;
			expect((await read(0)).stale).toBe(true);
			await instances[0].settleTail();
			expect(await read(0)).toMatchObject({ value: `v${origin.version}`, stale: false });
		}
	});

	it('serves stale through a failing refresh and lets the next instance try after the claim lapses', async () => {
		const { instances, origin, read, ttl } = await warmFleet(2);
		origin.down = true;
		later(ttl + 1);
		await read(0);
		await instances[0].settleTail();
		await read(1);
		await instances[1].settleTail();
		expect(origin.calls).toBe(2);

		origin.down = false;
		origin.version = 2;
		later(instances[0].RECLAIMABLE_AFTER_SECONDS);
		expect(await read(1)).toMatchObject({ value: 'v1', stale: true });
		await instances[1].settleTail();
		expect(await read(1)).toMatchObject({ value: 'v2', stale: false });
	});

	it('still refreshes on this instance when Redis fails', async () => {
		const { instances, origin, read, ttl } = await warmFleet(1);
		redis.fail('all');
		origin.version = 2;
		later(ttl + 1);
		expect(await read(0)).toMatchObject({ value: 'v1', stale: true });
		await instances[0].settleTail();
		expect(await read(0)).toMatchObject({ value: 'v2', stale: false });
	});
});
