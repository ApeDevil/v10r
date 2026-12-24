import type { PGlite } from '@electric-sql/pglite';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { botIpRanges } from '#lib/server/db/schema/analytics/bot-hits.ts';

const FETCH_SHARE_MS = 600;
const WRITE_RESERVE_MS = 10_000;

let testClient: PGlite;

vi.mock('#lib/server/db/index.ts', async () => {
	const { createTestDb } = await import('#lib/server/test/db.ts');
	const { db, client } = await createTestDb();
	testClient = client;
	return { db };
});
vi.mock('#lib/server/cache/index.ts', () => ({ redis: null }));
vi.mock('#lib/server/http/deadline.ts', async (importOriginal) => {
	const actual = await importOriginal<typeof import('#lib/server/http/deadline.ts')>();
	return { ...actual, startDeadline: () => actual.startDeadline(WRITE_RESERVE_MS + FETCH_SHARE_MS) };
});

const { db } = await import('#lib/server/db/index.ts');
const { botRangesRefresh } = await import('./bot-ranges-refresh');

const storedFor = async (source: 'openai' | 'google') =>
	(await db.select().from(botIpRanges).where(eq(botIpRanges.source, source))).map((row) => row.prefix);

beforeEach(async () => {
	await db.delete(botIpRanges);
	await db.insert(botIpRanges).values([
		{ source: 'openai', prefix: '192.0.2.0/24' },
		{ source: 'google', prefix: '198.51.100.0/24' },
	]);
});

afterEach(() => vi.unstubAllGlobals());
afterAll(async () => testClient?.close());

describe('botRangesRefresh under one budget', () => {
	it('spends one budget on hanging feeds, keeps the previous rows and names the exhausted run', async () => {
		let fetches = 0;
		vi.stubGlobal('fetch', () => {
			fetches++;
			return new Promise(() => {});
		});

		const startedAt = performance.now();
		await expect(botRangesRefresh()).rejects.toThrow(/incomplete \(run budget exhausted\) — openai: .*google: /s);

		expect(performance.now() - startedAt).toBeLessThan(FETCH_SHARE_MS * 3);
		expect(fetches).toBe(3);
		expect(await storedFor('openai')).toEqual(['192.0.2.0/24']);
		expect(await storedFor('google')).toEqual(['198.51.100.0/24']);
	});

	it('refreshes the feeds that answer and keeps the rows of one that fails', async () => {
		vi.stubGlobal('fetch', async (url: string) =>
			url.includes('openai.com')
				? new Response('down', { status: 503 })
				: Response.json({ prefixes: [{ ipv4Prefix: '203.0.113.0/24' }] }),
		);

		await expect(botRangesRefresh()).rejects.toThrow(/^bot range refresh incomplete — openai: /);

		expect(await storedFor('openai')).toEqual(['192.0.2.0/24']);
		expect(await storedFor('google')).toEqual(['203.0.113.0/24']);
	});
});
