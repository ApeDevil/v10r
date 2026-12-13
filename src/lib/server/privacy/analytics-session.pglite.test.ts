/**
 * Rights without an account (#198): access and erasure reach exactly the analytics session
 * the requester's browser holds, never rows matched by address — two people behind one
 * address with the same browser build share a visitor id, never a session cookie.
 */
import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { consentEvents, events, sessions } from '#lib/server/db/schema/analytics/index.ts';

let testClient: PGlite;

vi.mock('#lib/server/db/index.ts', async () => {
	const { createTestDb } = await import('#lib/server/test/db.ts');
	const { db, client } = await createTestDb();
	testClient = client;
	return { db };
});

const { db } = await import('#lib/server/db/index.ts');
const { eraseAnalyticsSession, readAnalyticsSession } = await import('./analytics-session');
const { recordConsentEvent } = await import('#lib/server/db/analytics/consent-mutations.ts');

afterAll(async () => {
	await testClient?.close();
});

const SHARED_VISITOR = 'v2_0123456789abcdef0123456789abcdef';
const MINE = 's_aaaaaaaaaaaaaaaa';
const NEIGHBOUR = 's_bbbbbbbbbbbbbbbb';

async function seedSession(id: string, path: string): Promise<void> {
	await db.insert(sessions).values({ id, visitorId: SHARED_VISITOR, entryPath: path, consentTier: 'analytics' });
	await db.insert(events).values({
		sessionId: id,
		visitorId: SHARED_VISITOR,
		eventType: 'pageview',
		path,
		consentTier: 'analytics',
	});
}

beforeEach(async () => {
	await db.delete(events);
	await db.delete(sessions);
	await seedSession(MINE, '/mine');
	await seedSession(NEIGHBOUR, '/neighbour');
});

describe('access to the session this browser holds', () => {
	it("returns this session's rows and none of a colliding visitor's", async () => {
		const record = await readAnalyticsSession(MINE);
		expect(record?.session.id).toBe(MINE);
		expect(record?.events.map((e) => e.path)).toEqual(['/mine']);
		expect(JSON.stringify(record)).not.toContain('/neighbour');
	});

	it('leaves admin attribution out of the copy', async () => {
		const record = await readAnalyticsSession(MINE);
		expect(Object.keys(record?.session ?? {})).not.toContain('pairedAdminUserId');
		expect(Object.keys(record?.session ?? {})).not.toContain('debugOwnerId');
	});

	it('answers a malformed or unknown cookie with nothing, without a match by visitor id', async () => {
		expect(await readAnalyticsSession('not-a-session')).toBeNull();
		expect(await readAnalyticsSession('s_cccccccccccccccc')).toBeNull();
	});
});

describe('erasure of the session this browser holds', () => {
	it("deletes this session's events and session row and keeps the colliding visitor's", async () => {
		expect(await eraseAnalyticsSession(MINE)).toEqual({ events: 1, sessions: 1 });
		expect((await db.select().from(sessions)).map((s) => s.id)).toEqual([NEIGHBOUR]);
		expect((await db.select().from(events)).map((e) => e.path)).toEqual(['/neighbour']);
	});

	it('is idempotent and deletes nothing for a malformed cookie', async () => {
		await eraseAnalyticsSession(MINE);
		expect(await eraseAnalyticsSession(MINE)).toEqual({ events: 0, sessions: 0 });
		expect(await eraseAnalyticsSession('%')).toEqual({ events: 0, sessions: 0 });
		expect(await db.select().from(sessions)).toHaveLength(1);
	});
});

describe('consent evidence', () => {
	it('records the choice without a visitor key', async () => {
		await db.delete(consentEvents);
		await recordConsentEvent({ action: 'grant', tierBefore: null, tierAfter: 'analytics' });
		const [row] = await db.select().from(consentEvents);
		expect(row).toMatchObject({
			action: 'grant',
			tierBefore: null,
			tierAfter: 'analytics',
			visitorId: null,
			uaHash: null,
		});
	});
});
