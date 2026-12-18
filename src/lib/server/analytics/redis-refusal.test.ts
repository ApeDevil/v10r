import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('$app/env/private', async (importOriginal) => ({
	...(await importOriginal<Record<string, unknown>>()),
	UPSTASH_REDIS_REST_URL: 'https://fake-provider.upstash.io',
	UPSTASH_REDIS_REST_TOKEN: 'fake-token',
}));

type Mode = 'healthy' | 'refuse-writes' | 'hang';

const provider = {
	mode: 'healthy' as Mode,
	list: [] as unknown[],
	sent: [] as string[],
};

const READS = new Set(['get', 'llen', 'lrange']);

function answer(status: number, body: unknown): Response {
	return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

async function fakeFetch(_url: string | URL | Request, init?: RequestInit): Promise<Response> {
	const command = JSON.parse(String(init?.body)) as unknown[];
	const name = String(command[0]).toLowerCase();
	provider.sent.push(name);
	if (provider.mode === 'hang') {
		return new Promise((_, reject) => {
			init?.signal?.addEventListener('abort', () => reject(init.signal?.reason));
		});
	}
	if (provider.mode === 'refuse-writes' && !READS.has(name)) {
		return answer(400, { error: 'ERR write refused by the provider' });
	}
	if (name === 'rpush') {
		provider.list.push(...command.slice(2));
		return answer(200, { result: provider.list.length });
	}
	if (name === 'llen') return answer(200, { result: provider.list.length });
	return answer(200, { result: null });
}

vi.stubGlobal('fetch', fakeFetch);

const { redis, redisSuspendedUntil, resumeRedis, RedisSuspendedError } = await import('#lib/server/cache/index.ts');
const { createListBuffer } = await import('./list-buffer.ts');
const { BOT_HIT_WRITE_INTERVAL_MS } = await import('./config.ts');

interface Counted {
	key: string;
	n: number;
}

function pageRequestLane(pendingCap = 50) {
	return createListBuffer<Counted>({
		name: 'refusal buffer',
		key: 'test:refusal:pending',
		pendingCap,
		backlogCap: 20_000,
		flushBatch: 500,
		unit: 'requests',
		weight: (entry) => entry.n,
	});
}

const hold = (buffer: ReturnType<typeof pageRequestLane>, key: string) =>
	buffer.hold(
		key,
		() => ({ key, n: 1 }),
		(held) => {
			held.n++;
		},
	);

beforeEach(() => {
	provider.mode = 'healthy';
	provider.list.length = 0;
	provider.sent.length = 0;
	resumeRedis();
	vi.spyOn(console, 'error').mockImplementation(() => {});
	vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
});

describe('a provider that refuses writes while it still answers reads', () => {
	it('suspends the writes, keeps the reads, bounds what is held and recovers through one probe', async () => {
		vi.useFakeTimers({ toFake: ['Date'] });
		vi.setSystemTime(new Date('2026-12-16T10:00:00Z'));
		const buffer = pageRequestLane();

		await hold(buffer, '/a');
		expect(provider.sent).toEqual(['rpush']);

		provider.mode = 'refuse-writes';
		const twoHours = 2 * 3_600;
		for (let second = 0; second < twoHours; second++) {
			vi.setSystemTime(Date.now() + 1_000);
			await hold(buffer, `/route-${second % 80}`);
			if (second % 60 === 0) await expect(redis?.get('session:epoch')).resolves.toBeNull();
		}

		const writes = provider.sent.filter((name) => name === 'rpush').length - 1;
		const reads = provider.sent.filter((name) => name === 'get').length;
		expect(reads).toBe(twoHours / 60);
		expect(writes).toBe(7);
		expect(redisSuspendedUntil('write')).not.toBeNull();
		expect(redisSuspendedUntil('read')).toBeNull();
		await expect(redis?.set('session:epoch', '1')).rejects.toBeInstanceOf(RedisSuspendedError);

		const coverage = buffer.coverage();
		expect(coverage.heldUnits).toBe(1 + twoHours);
		expect(coverage.droppedUnits.pendingCap).toBeGreaterThan(0);
		expect(coverage.droppedUnits.unavailable).toBeGreaterThan(0);

		provider.mode = 'healthy';
		vi.setSystemTime((redisSuspendedUntil('write') ?? Date.now()) + 1);
		const before = provider.sent.length;
		await hold(buffer, '/after');
		expect(provider.sent.slice(before)).toEqual(['rpush']);
		expect(redisSuspendedUntil('write')).toBeNull();
		expect(provider.list.length).toBeLessThanOrEqual(1 + 50 + 50);

		vi.setSystemTime(Date.now() + BOT_HIT_WRITE_INTERVAL_MS);
		await hold(buffer, '/later');
		expect(provider.sent.at(-1)).toBe('rpush');
	});
});

describe('a provider that stops answering', () => {
	it('gives up within the request timeout and skips every command afterwards', async () => {
		provider.mode = 'hang';
		const started = Date.now();
		await expect(redis?.get('session:epoch')).rejects.toThrow();
		expect(Date.now() - started).toBeLessThan(3_000);
		expect(redisSuspendedUntil('read')).not.toBeNull();
		const sent = provider.sent.length;
		await expect(redis?.rpush('test:refusal:pending', '{}')).rejects.toBeInstanceOf(RedisSuspendedError);
		expect(provider.sent.length).toBe(sent);
	});
});
