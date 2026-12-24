/**
 * Analytics rollup — the daily (date, path) upsert cron.
 *
 * Real PGlite so the recursive CTE + INSERT … ON CONFLICT … RETURNING runs the
 * actual SQL. The count assertion doubles as a pin on `rowCountOf(RETURNING)`:
 * a raw `.rowCount` read exists only on the pg QueryResult shape and reports 0
 * under pglite.
 */
import type { PGlite } from '@electric-sql/pglite';
import { sql } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { dailyPageStats, events, sessions } from '#lib/server/db/schema/analytics/index.ts';

let testClient: PGlite;

vi.mock('#lib/server/db/index.ts', async () => {
	const { createTestDb } = await import('#lib/server/test/db.ts');
	const { db, client } = await createTestDb();
	testClient = client;
	return { db };
});

const { db } = await import('#lib/server/db/index.ts');
const { analyticsRollup } = await import('./analytics-rollup');

afterAll(async () => {
	await testClient?.close();
});

function yesterdayAt(hour: number): Date {
	const d = new Date();
	d.setDate(d.getDate() - 1);
	d.setHours(hour, 0, 0, 0);
	return d;
}

beforeEach(async () => {
	await db.delete(dailyPageStats);
	await db.delete(events);
	await db.delete(sessions);

	await db.insert(sessions).values([
		// Single-page, no engagement → bounce. Confirmed: the headline columns
		// count confirmed sessions only.
		{
			id: 's_bounce',
			visitorId: 'v1',
			pageCount: 1,
			entryPath: '/a',
			startedAt: yesterdayAt(9),
			humanConfirmedAt: yesterdayAt(9),
		},
		// Multi-page, engaged → not a bounce.
		{
			id: 's_engaged',
			visitorId: 'v2',
			pageCount: 2,
			entryPath: '/a',
			startedAt: yesterdayAt(10),
			humanConfirmedAt: yesterdayAt(10),
		},
	]);

	await db.insert(events).values([
		{ sessionId: 's_bounce', visitorId: 'v1', eventType: 'pageview', path: '/a', timestamp: yesterdayAt(9) },
		{ sessionId: 's_engaged', visitorId: 'v2', eventType: 'pageview', path: '/a', timestamp: yesterdayAt(10) },
		{ sessionId: 's_engaged', visitorId: 'v2', eventType: 'pageview', path: '/b', timestamp: yesterdayAt(11) },
		{
			sessionId: 's_engaged',
			visitorId: 'v2',
			eventType: 'action',
			path: '/a',
			metadata: { event: 'engagement', seconds: '45' },
			timestamp: yesterdayAt(10),
		},
	]);
});

describe('analyticsRollup', () => {
	it('rolls up yesterday into one row per path and reports the upserted count', async () => {
		const count = await analyticsRollup();
		expect(count).toBe(2); // /a and /b

		const rows = await db.select().from(dailyPageStats);
		const byPath = new Map(rows.map((r) => [r.path, r]));

		const a = byPath.get('/a');
		expect(a?.pageviews).toBe(2);
		expect(a?.uniqueVisitors).toBe(2);
		expect(a?.avgDurationMs).toBe(45_000);

		const b = byPath.get('/b');
		expect(b?.pageviews).toBe(1);
		expect(b?.uniqueVisitors).toBe(1);
	});

	it('is idempotent — a re-run upserts the same rows instead of duplicating them', async () => {
		expect(await analyticsRollup()).toBe(2);
		expect(await analyticsRollup()).toBe(2);
		expect(await db.select().from(dailyPageStats)).toHaveLength(2);
	});

	it('computes bounce rate from single-page unengaged sessions only', async () => {
		await analyticsRollup();
		const rows = await db.select().from(dailyPageStats);
		const pathA = rows.find((r) => r.path === '/a');
		// Two sessions touched /a; only s_bounce (single page, no engagement) bounces.
		expect(pathA?.bounceRate).toBe(50);
	});

	it('splits unconfirmed traffic into its own column — a crawler-only path still gets a row', async () => {
		await db.insert(sessions).values([
			// Never corroborated by client JS — the spoofed-header crawler shape.
			{ id: 's_crawler', visitorId: 'v_crawler', pageCount: 1, entryPath: '/c', startedAt: yesterdayAt(12) },
		]);
		await db.insert(events).values([
			{ sessionId: 's_crawler', visitorId: 'v_crawler', eventType: 'pageview', path: '/c', timestamp: yesterdayAt(12) },
			{ sessionId: 's_crawler', visitorId: 'v_crawler', eventType: 'pageview', path: '/a', timestamp: yesterdayAt(12) },
		]);

		await analyticsRollup();
		const rows = await db.select().from(dailyPageStats);
		const byPath = new Map(rows.map((r) => [r.path, r]));

		// /c saw only the crawler: zeroed headline columns, its own count carried.
		const c = byPath.get('/c');
		expect(c?.pageviews).toBe(0);
		expect(c?.uniqueVisitors).toBe(0);
		expect(c?.unconfirmedPageviews).toBe(1);

		// /a keeps its confirmed numbers untouched by the crawler's visit there.
		const a = byPath.get('/a');
		expect(a?.pageviews).toBe(2);
		expect(a?.uniqueVisitors).toBe(2);
		expect(a?.unconfirmedPageviews).toBe(1);
		expect(a?.bounceRate).toBe(50);
	});

	it('excludes debug-owned events entirely', async () => {
		const { user } = await import('#lib/server/db/schema/index.ts');
		await db.insert(user).values({ id: 'admin-ro', name: 'A', email: 'ro@example.com' }).onConflictDoNothing();
		await db.insert(events).values([
			{
				sessionId: 's_engaged',
				visitorId: 'v2',
				eventType: 'pageview',
				path: '/a',
				debugOwnerId: 'admin-ro',
				timestamp: yesterdayAt(12),
			},
		]);

		await analyticsRollup();
		const rows = await db.select().from(dailyPageStats);
		const pathA = rows.find((r) => r.path === '/a');
		expect(pathA?.pageviews).toBe(2); // unchanged — the tagged event never reached the CTE
	});

	it('averages engaged time over sessions, so reloading a page does not weigh a session twice', async () => {
		await db.insert(sessions).values({
			id: 's_quick',
			visitorId: 'v3',
			pageCount: 1,
			entryPath: '/a',
			startedAt: yesterdayAt(13),
			humanConfirmedAt: yesterdayAt(13),
		});
		await db.insert(events).values([
			{ sessionId: 's_engaged', visitorId: 'v2', eventType: 'pageview', path: '/a', timestamp: yesterdayAt(12) },
			{ sessionId: 's_quick', visitorId: 'v3', eventType: 'pageview', path: '/a', timestamp: yesterdayAt(13) },
			{
				sessionId: 's_quick',
				visitorId: 'v3',
				eventType: 'action',
				path: '/a',
				metadata: { event: 'engagement', seconds: '15' },
				timestamp: yesterdayAt(13),
			},
		]);

		await analyticsRollup();
		const pathA = (await db.select().from(dailyPageStats)).find((r) => r.path === '/a');
		expect(pathA?.pageviews).toBe(4);
		expect(pathA?.avgDurationMs).toBe(30_000);
	});

	it.each([
		'UTC',
		'America/New_York',
		'Asia/Tokyo',
	])('counts exactly the UTC day it is asked for when the database session runs in %s', async (zone) => {
		await db.execute(sql.raw(`SET TIME ZONE '${zone}'`));
		try {
			const at = (iso: string) => ({
				sessionId: 's_bounce',
				visitorId: 'v1',
				eventType: 'pageview' as const,
				path: '/edge',
				timestamp: new Date(iso),
			});
			await db
				.insert(events)
				.values([
					at('2026-03-07T23:59:59.999Z'),
					at('2026-03-08T00:00:00.000Z'),
					at('2026-03-08T23:59:59.999Z'),
					at('2026-03-09T00:00:00.000Z'),
				]);
			await analyticsRollup('2026-03-08');
			const rows = await db.select().from(dailyPageStats);
			expect(rows.map((r) => [r.date, r.path, r.pageviews])).toEqual([['2026-03-08', '/edge', 2]]);
		} finally {
			await db.execute(sql.raw(`SET TIME ZONE 'UTC'`));
		}
	});

	it('recomputes a day that gained late events, and leaves the other days alone', async () => {
		await analyticsRollup();
		const late = { sessionId: 's_engaged', visitorId: 'v2', eventType: 'pageview' as const };
		await db.insert(events).values([
			{ ...late, path: '/b', timestamp: yesterdayAt(12) },
			{ ...late, path: '/b', timestamp: new Date('2026-03-08T12:00:00Z') },
		]);
		await analyticsRollup();
		const rows = await db.select().from(dailyPageStats);
		expect(rows.find((r) => r.path === '/b')?.pageviews).toBe(2);
		expect(new Set(rows.map((r) => r.date)).size).toBe(1);
	});

	it('refuses a malformed day before it reaches the database', async () => {
		await expect(analyticsRollup('2026-3-8')).rejects.toThrow(/invalid day/);
	});
});
