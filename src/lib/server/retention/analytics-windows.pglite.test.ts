import type { PGlite } from '@electric-sql/pglite';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
	botHits,
	consentEvents,
	dailyPageStats,
	events,
	pageRequestCounts,
	sessions,
	userEvents,
	visitorDaySalts,
} from '#lib/server/db/schema/analytics/index.ts';
import { user } from '#lib/server/db/schema/auth/_better-auth.ts';

let testClient: PGlite;

vi.mock('#lib/server/db/index.ts', async () => {
	const { createTestDb } = await import('#lib/server/test/db.ts');
	const { db, client } = await createTestDb();
	testClient = client;
	return { db };
});

const { db } = await import('#lib/server/db/index.ts');
const { analyticsCleanup } = await import('#lib/server/jobs/analytics-cleanup.ts');
const { retentionCutoff } = await import('./schedule');

const NOW = new Date('2026-12-23T03:00:00.000Z');
const DAY_MS = 86_400_000;

beforeEach(() => {
	vi.useFakeTimers({ toFake: ['Date'], now: NOW });
});

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllEnvs();
});

afterAll(async () => {
	await testClient?.close();
});

describe('retentionCutoff', () => {
	it.each([
		'UTC',
		'America/New_York',
		'Pacific/Auckland',
	])('is whole days of 24 hours before now in %s, also across a clock change', (zone) => {
		vi.stubEnv('TZ', zone);
		for (const now of [new Date('2026-11-02T03:00:00Z'), new Date('2026-04-06T03:00:00Z')]) {
			expect(now.getTime() - retentionCutoff('visitor-day-salts', now).getTime()).toBe(DAY_MS);
			expect(now.getTime() - retentionCutoff('analytics-events', now).getTime()).toBe(60 * DAY_MS);
		}
	});
});

describe('analyticsCleanup at the edge of each window', () => {
	const edge = (id: Parameters<typeof retentionCutoff>[0]) => retentionCutoff(id, NOW);
	const older = (at: Date) => new Date(at.getTime() - 1);
	const dayBefore = (at: Date) => new Date(at.getTime() - DAY_MS).toISOString().slice(0, 10);
	const dayOf = (at: Date) => at.toISOString().slice(0, 10);

	it('deletes what is past its own window, keeps the row on the edge, and changes nothing on a second run', async () => {
		await db.insert(user).values({ id: 'u1', name: 'U', email: 'u@example.com' });
		const session = { visitorId: 'v', entryPath: '/' };
		const event = { sessionId: 's', visitorId: 'v', eventType: 'pageview' as const };
		const own = { userId: 'u1', surface: 'account' as const, eventType: 'pageview' as const, route: '/account' };
		const hit = {
			family: 'bot',
			category: 'scanner' as const,
			verification: 'unchecked' as const,
			status: 200,
			agentSurface: true,
		};
		const [sessionEdge, eventEdge, userEdge, consentEdge, botEdge] = [
			edge('analytics-sessions'),
			edge('analytics-events'),
			edge('analytics-user-events'),
			edge('consent-events'),
			edge('bot-hits'),
		];
		const statsEdge = edge('analytics-aggregates');
		const requestsEdge = edge('page-request-counts');

		await db.insert(sessions).values([
			{ ...session, id: 'keep', startedAt: sessionEdge },
			{ ...session, id: 'gone', startedAt: older(sessionEdge) },
		]);
		await db.insert(events).values([
			{ ...event, path: '/keep', timestamp: eventEdge },
			{ ...event, path: '/gone', timestamp: older(eventEdge) },
		]);
		await db.insert(userEvents).values([
			{ ...own, path: '/keep', timestamp: userEdge },
			{ ...own, path: '/gone', timestamp: older(userEdge) },
		]);
		await db.insert(consentEvents).values([
			{ action: 'grant', tierAfter: 'analytics', timestamp: consentEdge },
			{ action: 'grant', tierAfter: 'necessary', timestamp: older(consentEdge) },
		]);
		await db.insert(botHits).values([
			{ ...hit, path: '/keep', timestamp: botEdge },
			{ ...hit, path: '/gone', timestamp: older(botEdge) },
		]);
		await db.insert(dailyPageStats).values([
			{ date: dayOf(statsEdge), path: '/keep' },
			{ date: dayBefore(statsEdge), path: '/gone' },
		]);
		await db.insert(pageRequestCounts).values([
			{ day: dayOf(requestsEdge), route: '/keep', requests: 1 },
			{ day: dayBefore(requestsEdge), route: '/gone', requests: 1 },
		]);

		const remaining = async () => ({
			sessions: (await db.select({ id: sessions.id }).from(sessions)).map((r) => r.id),
			events: (await db.select({ path: events.path }).from(events)).map((r) => r.path),
			userEvents: (await db.select({ path: userEvents.path }).from(userEvents)).map((r) => r.path),
			consent: (await db.select({ tier: consentEvents.tierAfter }).from(consentEvents)).map((r) => r.tier),
			bots: (await db.select({ path: botHits.path }).from(botHits)).map((r) => r.path),
			stats: (await db.select({ path: dailyPageStats.path }).from(dailyPageStats)).map((r) => r.path),
			requests: (await db.select({ route: pageRequestCounts.route }).from(pageRequestCounts)).map((r) => r.route),
		});
		const kept = {
			sessions: ['keep'],
			events: ['/keep'],
			userEvents: ['/keep'],
			consent: ['analytics'],
			bots: ['/keep'],
			stats: ['/keep'],
			requests: ['/keep'],
		};

		expect(await analyticsCleanup()).toBe(1);
		expect(await remaining()).toEqual(kept);
		expect(await analyticsCleanup()).toBe(0);
		expect(await remaining()).toEqual(kept);
	});

	it("keeps the salts of today and of the edge day only, so an older day's visitors cannot be recomputed", async () => {
		const salt = 'a'.repeat(64);
		await db.delete(visitorDaySalts);
		await db.insert(visitorDaySalts).values(['2026-12-23', '2026-12-22', '2026-12-21'].map((day) => ({ day, salt })));
		await analyticsCleanup();
		const left = await db.select({ day: visitorDaySalts.day }).from(visitorDaySalts);
		expect(left.map((row) => row.day).sort()).toEqual(['2026-12-22', '2026-12-23']);
	});
});
