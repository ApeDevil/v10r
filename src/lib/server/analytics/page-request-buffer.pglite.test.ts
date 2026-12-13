import type { PGlite } from '@electric-sql/pglite';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { botHits, pageRequestCounts } from '#lib/server/db/schema/analytics/index.ts';

let testClient: PGlite;

vi.mock('#lib/server/db/index.ts', async () => {
	const { createTestDb } = await import('#lib/server/test/db.ts');
	const { db, client } = await createTestDb();
	testClient = client;
	return { db };
});

const list = vi.hoisted(() => [] as unknown[]);
const redis = vi.hoisted(() => ({
	rpush: vi.fn(async (_key: string, ...entries: unknown[]) => {
		list.push(...entries.map((e) => JSON.parse(JSON.stringify(e))));
		return list.length;
	}),
	ltrim: vi.fn(async (_key: string, start: number, stop: number) => {
		const from = start < 0 ? Math.max(list.length + start, 0) : start;
		const to = stop < 0 ? list.length + stop : stop;
		list.splice(0, list.length, ...list.slice(from, to + 1));
	}),
	llen: vi.fn(async () => list.length),
	lpop: vi.fn(async (_key: string, count: number) => {
		const taken = list.splice(0, count);
		return taken.length > 0 ? taken : null;
	}),
}));
vi.mock('#lib/server/cache/index.ts', () => ({ redis, redisSuspendedUntil: () => null }));

const { db } = await import('#lib/server/db/index.ts');
const { countPageRequest, flushPageRequests, resetPageRequestWriteBudget } = await import('./page-request-buffer');
const { BOT_HIT_WRITE_INTERVAL_MS, PAGE_REQUEST_PENDING_CAP } = await import('./config');
const { insertBotHits } = await import('#lib/server/db/analytics/bot-mutations.ts');
const { getBotCategories, getBotFamilies } = await import('#lib/server/db/analytics/bot-queries.ts');
const { getRouteHotPaths } = await import('#lib/server/db/analytics/perf-queries.ts');

afterAll(async () => {
	await testClient?.close();
});

describe('page-request lane', () => {
	beforeEach(async () => {
		vi.useFakeTimers({ toFake: ['Date'] });
		vi.setSystemTime(new Date('2026-12-12T10:00:00Z'));
		resetPageRequestWriteBudget();
		list.length = 0;
		redis.rpush.mockClear();
		await db.delete(pageRequestCounts);
	});
	afterEach(() => {
		vi.useRealTimers();
		vi.restoreAllMocks();
	});

	it('folds a crawl into one entry per key and one command per interval', async () => {
		for (let n = 0; n < 1_000; n++) await countPageRequest('/ontology', 'DE');
		await countPageRequest('/ontology', undefined);
		expect(redis.rpush).toHaveBeenCalledTimes(1);

		vi.setSystemTime(Date.now() + BOT_HIT_WRITE_INTERVAL_MS);
		await countPageRequest('/blog', 'DE');
		expect(redis.rpush).toHaveBeenCalledTimes(2);
		expect(list).toEqual([
			{ day: '2026-12-12', route: '/ontology', country: 'DE', requests: 1 },
			{ day: '2026-12-12', route: '/ontology', country: 'DE', requests: 999 },
			{ day: '2026-12-12', route: '/ontology', country: null, requests: 1 },
			{ day: '2026-12-12', route: '/blog', country: 'DE', requests: 1 },
		]);
	});

	it('flushes into summed counters, null country included, and adds to what is there', async () => {
		list.push(
			{ day: '2026-12-12', route: '/ontology', country: 'DE', requests: 3 },
			{ day: '2026-12-12', route: '/ontology', country: 'DE', requests: 4 },
			{ day: '2026-12-12', route: '/ontology', country: null, requests: 2 },
			{ day: 'not-a-day', route: '/x', country: null, requests: 1 },
		);
		expect(await flushPageRequests()).toBe(4);
		list.push({ day: '2026-12-12', route: '/ontology', country: null, requests: 5 });
		await flushPageRequests();

		const rows = await db.select().from(pageRequestCounts);
		const byCountry = Object.fromEntries(rows.map((r) => [r.country ?? '-', r.requests]));
		expect(byCountry).toEqual({ DE: 7, '-': 7 });
		expect(list).toHaveLength(0);

		const hot = await getRouteHotPaths(1);
		expect(hot).toEqual([{ route: '/ontology', renders: 14, botHits: 0 }]);
	});

	it('counts only hits on new keys past the cap as dropped', async () => {
		vi.spyOn(console, 'warn').mockImplementation(() => undefined);
		await countPageRequest('/a', 'DE');
		for (let n = 0; n < PAGE_REQUEST_PENDING_CAP + 3; n++) await countPageRequest(`/r${n}`, 'DE');
		await countPageRequest('/r0', 'DE');
		vi.setSystemTime(Date.now() + BOT_HIT_WRITE_INTERVAL_MS);
		await countPageRequest('/r0', 'DE');
		expect(list).toHaveLength(1 + PAGE_REQUEST_PENDING_CAP);
		expect(console.warn).toHaveBeenCalledWith(expect.stringContaining('3 requests not recorded'));
	});
});

describe('bot lane counted rows', () => {
	beforeEach(async () => {
		await db.delete(botHits);
	});

	it('every reader sums hits instead of counting rows', async () => {
		await insertBotHits([
			{ family: 'gptbot', category: 'ai_training', verification: 'verified', route: '/blog', status: 200, hits: 40 },
			{ family: 'gptbot', category: 'ai_training', verification: 'spoofed', route: '/blog', status: 200, hits: 2 },
			{ family: 'curl', category: 'tool', verification: 'unpublished', route: '/blog', status: 200 },
		]);
		const families = await getBotFamilies(1);
		expect(families.find((f) => f.family === 'gptbot')).toMatchObject({
			hits: 42,
			verified: 40,
			spoofed: 2,
			unchecked: 0,
		});
		expect(await getBotCategories(1)).toEqual([
			{ category: 'ai_training', hits: 42 },
			{ category: 'tool', hits: 1 },
		]);
		expect(await getRouteHotPaths(1)).toEqual([{ route: '/blog', renders: 0, botHits: 43 }]);
	});
});
