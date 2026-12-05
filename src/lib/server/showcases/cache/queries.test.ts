/**
 * The cache showcase reads its keys from Redis once per interval per instance, not once per page
 * view, and a write through the showcase makes the next view read again. Redis is mocked.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const fake = vi.hoisted(() => ({
	redis: {
		ping: vi.fn(async () => 'PONG'),
		keys: vi.fn(async () => ['showcase:a', 'showcase:ttl:b']),
		type: vi.fn(async () => 'string'),
		ttl: vi.fn(async (key: string) => (key.includes(':ttl:') ? 100 : -1)),
		set: vi.fn(async () => 'OK'),
	},
}));

vi.mock('#lib/server/cache/index.ts', () => ({
	redis: fake.redis,
	CacheError: class extends Error {},
}));

const { forgetShowcaseRead, listShowcaseEntries, verifyConnection } = await import('./queries');
const { setString } = await import('./mutations');

describe('showcase key reads', () => {
	beforeEach(() => {
		forgetShowcaseRead();
		vi.clearAllMocks();
	});

	it('answers repeated views from one read', async () => {
		const views = await Promise.all([listShowcaseEntries(), listShowcaseEntries(), verifyConnection()]);
		await listShowcaseEntries();
		expect(fake.redis.keys).toHaveBeenCalledTimes(1);
		expect(fake.redis.ping).toHaveBeenCalledTimes(1);
		expect(views[0]).toHaveLength(2);
		expect(views[2].keyCount).toBe(2);
	});

	it('reads again after a write through the showcase', async () => {
		await listShowcaseEntries();
		await setString('showcase:c', 'v');
		await listShowcaseEntries();
		expect(fake.redis.keys).toHaveBeenCalledTimes(2);
	});

	it('counts TTLs down from the read instead of asking again', async () => {
		vi.useFakeTimers();
		try {
			await listShowcaseEntries();
			vi.advanceTimersByTime(10_000);
			const entries = await listShowcaseEntries();
			expect(entries.find((e) => e.key === 'showcase:ttl:b')?.ttl).toBe(90);
			expect(fake.redis.ttl).toHaveBeenCalledTimes(2);
		} finally {
			vi.useRealTimers();
		}
	});
});

describe('a write during a read', () => {
	it('does not keep the read that started before the write', async () => {
		forgetShowcaseRead();
		vi.clearAllMocks();
		let release: (keys: string[]) => void = () => {};
		fake.redis.keys.mockImplementationOnce(
			() =>
				new Promise<string[]>((resolve) => {
					release = resolve;
				}),
		);
		const before = listShowcaseEntries();
		await setString('showcase:c', 'v');
		release(['showcase:a']);
		await before;
		fake.redis.keys.mockResolvedValueOnce(['showcase:a', 'showcase:c']);
		const after = await listShowcaseEntries();
		expect(after.map((e) => e.key)).toContain('showcase:c');
		expect(fake.redis.keys).toHaveBeenCalledTimes(2);
	});
});
