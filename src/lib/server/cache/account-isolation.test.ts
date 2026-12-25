import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CachePolicy } from './index';
import { createSharedRedis, type RedisFault, type SharedRedis, startCacheInstance } from './shared-redis.fixture';

type Instance = Awaited<ReturnType<typeof startCacheInstance>>;
type Owner = 'ada' | 'bob';

const SHARED_STORES: [string, RedisFault | 'not configured'][] = [
	['answering', 'none'],
	['refusing writes', 'writes'],
	['down', 'all'],
	['not configured', 'not configured'],
];

beforeEach(() => {
	vi.useFakeTimers({ now: Date.parse('2026-12-25T12:00:00Z') });
	vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
});

async function startInstances(store: RedisFault | 'not configured'): Promise<[Instance, Instance]> {
	const redis: SharedRedis | null = store === 'not configured' ? null : createSharedRedis();
	if (store !== 'not configured') redis?.fail(store);
	return [await startCacheInstance(redis), await startCacheInstance(redis)];
}

function createOrigin() {
	let asked = 0;
	const revision: Record<Owner, number> = { ada: 1, bob: 1 };
	return {
		get asked() {
			return asked;
		},
		change: (owner: Owner) => ++revision[owner],
		read: (owner: Owner) => async () => {
			asked++;
			return { owner, revision: revision[owner], at: Date.now() };
		},
	};
}

describe.each(SHARED_STORES)('two accounts on one cache, shared store %s', (_label, store) => {
	it.each([
		['process memory off', false],
		['process memory on', true],
	])('never answers one with the other across sign-out, switch and stale reads, %s', async (_memory, local) => {
		const instances = await startInstances(store);
		const origin = createOrigin();
		const policy: CachePolicy = instances[0].definePolicy({
			namespace: 'inbox',
			scope: 'per-user',
			ttl: 60,
			staleFor: 30,
			jitter: 0,
			local,
		});
		const steps: [Owner, number][] = [
			['ada', 0],
			['bob', 0],
			['bob', 70],
			['ada', 0],
			['bob', 0],
			['ada', 95],
			['bob', 1],
		];
		let reads = 0;
		for (const [owner, secondsLater] of steps) {
			vi.advanceTimersByTime(secondsLater * 1000);
			origin.change(owner);
			for (const instance of instances) {
				const read = await instance.readThrough(policy, { id: 'unread', owner }, origin.read(owner));
				reads++;
				expect(read.value.owner).toBe(owner);
				expect((Date.now() - read.value.at) / 1000).toBeLessThanOrEqual(policy.ttl + policy.staleFor);
				await instance.settleTail();
			}
		}
		expect(origin.asked).toBeLessThanOrEqual(reads);
	});

	it('keeps accounts apart when both ask in the same turn', async () => {
		const [instance] = await startInstances(store);
		const origin = createOrigin();
		const policy = instance.definePolicy({ namespace: 'inbox', scope: 'per-user', ttl: 60 });
		const asking: Owner[] = ['ada', 'bob', 'ada', 'bob'];
		const reads = await Promise.all(
			asking.map((owner) => instance.readThrough(policy, { id: 'unread', owner }, origin.read(owner))),
		);
		expect(reads.map((read) => read.value.owner)).toEqual(asking);
		expect(origin.asked).toBe(2);
	});

	it('lets no reader write its own data into the value the next reader gets', async () => {
		const [instance] = await startInstances(store);
		const policy = instance.definePolicy({ namespace: 'catalog', scope: 'shared', ttl: 60 });
		const read = () => instance.readThrough(policy, { id: 'all' }, async () => ({ items: [{ note: '' }] }));

		const [forAda, forBob] = await Promise.all([read(), read()]);
		expect(() => {
			forAda.value.items[0].note = 'private to Ada';
		}).toThrow(TypeError);
		expect(forBob.value.items[0].note).toBe('');
		expect((await read()).value.items[0].note).toBe('');
	});
});

describe('a shared answer that reached this process from another instance', () => {
	it('is as closed to its readers as one computed here', async () => {
		const [writer, reader] = await startInstances('none');
		const policy = writer.definePolicy({ namespace: 'catalog', scope: 'shared', ttl: 60 });
		await writer.readThrough(policy, { id: 'all' }, async () => ({ items: ['public'] }));

		const { tier, value } = await reader.readThrough<{ items: string[] }>(policy, { id: 'all' }, () =>
			Promise.reject(new Error('the value is stored')),
		);
		expect(tier).toBe('shared');
		expect(() => value.items.push('private to Ada')).toThrow(TypeError);
	});
});
