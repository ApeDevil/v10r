import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { botHits, events, pageRequestCounts, sessions } from '#lib/server/db/schema/analytics/index.ts';
import { user } from '#lib/server/db/schema/auth/_better-auth.ts';

let testClient: PGlite;

vi.mock('#lib/server/db/index.ts', async () => {
	const { createTestDb } = await import('#lib/server/test/db.ts');
	const { db, client } = await createTestDb();
	testClient = client;
	return { db };
});

const { db } = await import('#lib/server/db/index.ts');
const { getMeasureInputs } = await import('./measure-inputs');

const DAY_MS = 86_400_000;
const today = new Date().toISOString().slice(0, 10);
const weekAgo = new Date(Date.now() - 7 * DAY_MS).toISOString().slice(0, 10);

afterAll(async () => {
	await testClient?.close();
});

beforeEach(async () => {
	await db.delete(events);
	await db.delete(sessions);
	await db.delete(pageRequestCounts);
	await db.delete(botHits);
	await db.delete(user);
});

async function visit(id: string, opts: { confirmed: boolean; consented: boolean; operator?: string; at?: Date }) {
	const at = opts.at ?? new Date();
	await db.insert(sessions).values({
		id,
		visitorId: `v_${id}`,
		entryPath: '/',
		startedAt: at,
		consentTier: opts.consented ? 'analytics' : 'necessary',
		humanConfirmedAt: opts.confirmed ? at : null,
		debugOwnerId: opts.operator ?? null,
	});
	await db.insert(events).values({
		sessionId: id,
		visitorId: `v_${id}`,
		eventType: 'pageview',
		path: '/',
		consentTier: opts.consented ? 'analytics' : 'necessary',
		timestamp: at,
		debugOwnerId: opts.operator ?? null,
	});
}

describe('getMeasureInputs', () => {
	it('reads an empty database as zeros with no freshness', async () => {
		expect(await getMeasureInputs(weekAgo)).toEqual({
			from: weekAgo,
			renderedRequests: 0,
			renderedRequestsThrough: null,
			confirmedPageviews: 0,
			confirmedVisitors: 0,
			confirmedSessions: 0,
			consentedPageviews: 0,
			consentedVisitors: 0,
			consentedSessions: 0,
			consentedUnconfirmedPageviews: 0,
			operatorPageviews: 0,
			vitalSamples: 0,
			declaredBotHits: 0,
			declaredBotHitsThrough: null,
		});
	});

	it('separates cohorts, keeps the operator out of the audience, and honours the window', async () => {
		await db.insert(user).values({ id: 'operator', name: 'Operator', email: 'operator@example.com' });
		await visit('a', { confirmed: true, consented: false });
		await visit('b', { confirmed: true, consented: true });
		await visit('c', { confirmed: false, consented: true });
		await visit('d', { confirmed: true, consented: true, operator: 'operator' });
		await visit('old', { confirmed: true, consented: true, at: new Date(Date.now() - 30 * DAY_MS) });
		await db.insert(events).values({
			sessionId: 'b',
			visitorId: 'v_b',
			eventType: 'timing',
			path: '/',
			consentTier: 'analytics',
			metadata: { metric: 'LCP', value: 1200 },
		});
		await db.insert(pageRequestCounts).values([
			{ day: today, route: '/', country: 'DE', requests: 40 },
			{ day: '2026-01-01', route: '/', country: null, requests: 999 },
		]);
		await db.insert(botHits).values({
			family: 'gptbot',
			category: 'ai_training',
			verification: 'verified',
			route: '/',
			status: 200,
			hits: 7,
		});

		expect(await getMeasureInputs(weekAgo)).toMatchObject({
			renderedRequests: 40,
			renderedRequestsThrough: today,
			confirmedPageviews: 2,
			confirmedVisitors: 2,
			confirmedSessions: 2,
			consentedPageviews: 1,
			consentedVisitors: 1,
			consentedSessions: 1,
			consentedUnconfirmedPageviews: 1,
			operatorPageviews: 1,
			vitalSamples: 1,
			declaredBotHits: 7,
			declaredBotHitsThrough: today,
		});
	});

	it('answers in one statement', async () => {
		const execute = vi.spyOn(db, 'execute');
		const select = vi.spyOn(db, 'select');
		await getMeasureInputs(weekAgo);
		expect(execute).toHaveBeenCalledTimes(1);
		expect(select).not.toHaveBeenCalled();
		execute.mockRestore();
		select.mockRestore();
	});
});
