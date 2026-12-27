import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSharedRedis, type SharedRedis, startCacheInstance } from './shared-redis.fixture';

type Instance = Awaited<ReturnType<typeof startCacheInstance>>;

const TTL = 60;
const STALE_FOR = 600;
const ARTICLE = { id: 'article' };

let redis: SharedRedis;

beforeEach(() => {
	vi.useFakeTimers({ now: Date.parse('2026-12-27T12:00:00Z') });
	vi.spyOn(console, 'error').mockImplementation(() => {});
	redis = createSharedRedis();
});

afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
});

const later = (seconds: number) => vi.setSystemTime(Date.now() + seconds * 1000);

function createSource() {
	let published: { text: string; revision: string } | null = { text: 'first', revision: 'r1' };
	let revisions = 1;
	let answering = Promise.resolve();
	const asked = { revision: 0, text: 0 };
	let down = false;
	return {
		asked,
		withdraw: () => {
			published = null;
		},
		publish: (text: string) => {
			published = { text, revision: `r${++revisions}` };
		},
		fail: (next: boolean) => {
			down = next;
		},
		holdAnswers() {
			const { promise, resolve } = Promise.withResolvers<void>();
			answering = promise;
			return () => {
				answering = Promise.resolve();
				resolve();
			};
		},
		async revision() {
			asked.revision++;
			if (down) throw new Error('source down');
			return published?.revision ?? null;
		},
		async text() {
			asked.text++;
			if (down) throw new Error('source down');
			const read = published;
			await answering;
			if (!read) throw new Error('withdrawn');
			return read.text;
		},
	};
}

type Source = ReturnType<typeof createSource>;

const articles = (instance: Instance) =>
	instance.definePolicy({ namespace: 'articles', ttl: TTL, staleFor: STALE_FOR, scope: 'shared', jitter: 0 });

const readCached = async (instance: Instance, source: Source) =>
	(await instance.readThrough(articles(instance), ARTICLE, source.text)).value;

const readChecked = async (instance: Instance, source: Source) =>
	(await instance.readWithdrawable(articles(instance), ARTICLE, source.revision, source.text))?.value ?? null;

async function purge(instance: Instance): Promise<boolean> {
	instance.clearLocalCache();
	return redis.del(instance.cacheKey(articles(instance), ARTICLE)).then(
		() => true,
		() => false,
	);
}

describe('withdrawing by purge from an age-bounded cache', () => {
	it('works while every copy is reachable and nothing is in flight', async () => {
		const instance = await startCacheInstance(redis);
		const source = createSource();
		await readCached(instance, source);
		source.withdraw();

		expect(await purge(instance)).toBe(true);
		await expect(readCached(instance, source)).rejects.toThrow('withdrawn');
	});

	it('brings the text back after a failed purge, also to an instance started later', async () => {
		const instance = await startCacheInstance(redis);
		const source = createSource();
		await readCached(instance, source);
		source.withdraw();
		redis.fail('writes');

		expect(await purge(instance)).toBe(false);
		expect(await readCached(instance, source)).toBe('first');
		expect(await readCached(await startCacheInstance(redis), source)).toBe('first');
	});

	it('leaves the copy another instance holds, even once a repeated purge succeeds', async () => {
		const [purging, other] = [await startCacheInstance(redis), await startCacheInstance(redis)];
		const source = createSource();
		await readCached(purging, source);
		await readCached(other, source);
		source.withdraw();
		redis.fail('writes');
		await purge(purging);
		redis.fail('none');

		expect(await purge(purging)).toBe(true);
		await expect(readCached(purging, source)).rejects.toThrow('withdrawn');
		expect(await readCached(other, source)).toBe('first');
	});

	it('is undone by a refresh that loaded the text before the withdrawal', async () => {
		const instance = await startCacheInstance(redis);
		const source = createSource();
		await readCached(instance, source);
		later(TTL + 1);
		const answer = source.holdAnswers();
		await readCached(instance, source);
		const refresh = instance.settleTail();
		await vi.waitFor(() => expect(source.asked.text).toBe(2));
		source.withdraw();
		expect(await purge(instance)).toBe(true);
		answer();
		await refresh;

		expect(await readCached(instance, source)).toBe('first');
		expect(await readCached(await startCacheInstance(redis), source)).toBe('first');
	});

	it('exposes the text for the load time plus ttl plus staleFor when refreshes keep failing', async () => {
		const loadSeconds = 5;
		const instance = await startCacheInstance(redis);
		const source = createSource();
		const answer = source.holdAnswers();
		const loading = readCached(instance, source);
		await vi.waitFor(() => expect(source.asked.text).toBe(1));
		source.withdraw();
		later(loadSeconds);
		answer();
		await loading;

		later(TTL + STALE_FOR);
		expect(await readCached(instance, source)).toBe('first');
		await instance.settleTail();
		later(1);
		await expect(readCached(instance, source)).rejects.toThrow('withdrawn');
	});
});

describe('readWithdrawable', () => {
	it('answers an ordinary hit from memory: one revision asked, no load, no Redis command', async () => {
		const instance = await startCacheInstance(redis);
		const source = createSource();
		await readChecked(instance, source);
		const before = { ...source.asked, commands: redis.commands.length };

		const hit = await instance.readWithdrawable(articles(instance), ARTICLE, source.revision, source.text);
		expect(hit).toMatchObject({ value: 'first', tier: 'local', stale: false });
		expect(source.asked).toEqual({ revision: before.revision + 1, text: before.text });
		expect(redis.commands).toHaveLength(before.commands);
	});

	it.each([
		'none',
		'writes',
		'all',
	] as const)('withdraws at once on every instance without any purge, Redis fault: %s', async (fault) => {
		const running = [await startCacheInstance(redis), await startCacheInstance(redis)];
		const source = createSource();
		for (const instance of running) expect(await readChecked(instance, source)).toBe('first');
		redis.fail(fault);
		source.withdraw();

		for (const instance of [...running, await startCacheInstance(redis)]) {
			expect(await readChecked(instance, source)).toBeNull();
		}
		redis.fail('none');
		expect(await readChecked(await startCacheInstance(redis), source)).toBeNull();
	});

	it('keeps the text withdrawn when a refresh that loaded it earlier finishes late, and recovers on republish', async () => {
		const instance = await startCacheInstance(redis);
		const source = createSource();
		await readChecked(instance, source);
		later(TTL + 1);
		const answer = source.holdAnswers();
		await readChecked(instance, source);
		const refresh = instance.settleTail();
		await vi.waitFor(() => expect(source.asked.text).toBe(2));
		source.withdraw();
		answer();
		await refresh;

		const restarted = await startCacheInstance(redis);
		expect(await readChecked(instance, source)).toBeNull();
		expect(await readChecked(restarted, source)).toBeNull();

		source.publish('corrected');
		expect(await readChecked(instance, source)).toBe('corrected');
		expect(await readChecked(restarted, source)).toBe('corrected');
	});

	it('refuses rather than serve a copy whose revision it cannot check', async () => {
		const instance = await startCacheInstance(redis);
		const source = createSource();
		await readChecked(instance, source);
		source.fail(true);

		await expect(readChecked(instance, source)).rejects.toThrow('source down');
		source.fail(false);
		expect(await readChecked(instance, source)).toBe('first');
	});

	it('keeps an id and a revision that contain the separator apart', async () => {
		const instance = await startCacheInstance(redis);
		const read = (id: string, revision: string) =>
			instance.readWithdrawable(
				articles(instance),
				{ id },
				async () => revision,
				async () => `${id} ${revision}`,
			);

		expect((await read('a', '1@2'))?.value).toBe('a 1@2');
		expect((await read('a@1', '2'))?.value).toBe('a@1 2');
	});
});
