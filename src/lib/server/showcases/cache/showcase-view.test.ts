import { beforeEach, describe, expect, it, vi } from 'vitest';

const fake = vi.hoisted(() => ({
	keys: [] as string[],
	redis: {
		ping: vi.fn(async () => 'PONG'),
		keys: vi.fn(async () => fake.keys),
		type: vi.fn(async () => 'string'),
		ttl: vi.fn(async (key: string) => (key.includes(':ttl:') ? 100 : -1)),
		set: vi.fn(async (key: string, _value?: unknown, _options?: unknown): Promise<string | null> => {
			if (key.startsWith('showcase:')) fake.keys = [...fake.keys, key];
			return 'OK';
		}),
		hset: vi.fn(async (key: string) => fake.keys.push(key)),
		zadd: vi.fn(async (key: string) => fake.keys.push(key)),
		rpush: vi.fn(async (key: string) => fake.keys.push(key)),
	},
}));

vi.mock('#lib/server/cache/index.ts', async () => ({
	redis: fake.redis,
	...(await vi.importActual<object>('#lib/server/cache/errors.ts')),
}));

const SPENT_QUOTA = 'ERR max requests limit exceeded. Limit: 500000, Usage: 500000.';

async function freshModules() {
	vi.resetModules();
	const { showcaseView } = await import('./showcase-view');
	const { SEED_ENTRIES } = await import('./seed-entries');
	return { showcaseView, SEED_ENTRIES };
}

describe('what a cache page shows', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		vi.spyOn(console, 'error').mockImplementation(() => {});
		vi.spyOn(console, 'warn').mockImplementation(() => {});
		fake.keys = ['showcase:a', 'showcase:ttl:b'];
	});

	it('shows live entries and their latency while Redis answers', async () => {
		const { showcaseView } = await freshModules();
		const view = await showcaseView();
		expect(view.sample).toBe(false);
		expect(view.entries.map((entry) => entry.key)).toEqual(['showcase:a', 'showcase:ttl:b']);
		expect(view.latencyMs).toEqual(expect.any(Number));
		expect(fake.redis.set).not.toHaveBeenCalled();
	});

	it('shows labelled sample entries without a latency when the quota is spent, and asks again only later', async () => {
		const { showcaseView, SEED_ENTRIES } = await freshModules();
		fake.redis.ping.mockRejectedValueOnce(new Error(SPENT_QUOTA));
		const now = Date.now();
		const view = await showcaseView(false, now);
		expect(view).toMatchObject({ sample: true, latencyMs: null });
		expect(view.entries).toHaveLength(SEED_ENTRIES.length);

		const asked = fake.redis.ping.mock.calls.length + fake.redis.keys.mock.calls.length;
		expect((await showcaseView(false, now + 1000)).sample).toBe(true);
		expect(fake.redis.ping.mock.calls.length + fake.redis.keys.mock.calls.length).toBe(asked);
		expect((await showcaseView(false, now + 3_600_000)).sample).toBe(false);
	});

	it('fills an empty showcase for the first visitor', async () => {
		const { showcaseView, SEED_ENTRIES } = await freshModules();
		fake.keys = [];
		const view = await showcaseView();
		expect(view.sample).toBe(false);
		expect(view.entries).toHaveLength(SEED_ENTRIES.length);
	});

	it('leaves the refill to the instance that holds the lock', async () => {
		const { showcaseView } = await freshModules();
		fake.keys = [];
		fake.redis.set.mockResolvedValueOnce(null);
		expect((await showcaseView()).entries).toEqual([]);
		expect(fake.redis.set).toHaveBeenCalledTimes(1);
	});
});
