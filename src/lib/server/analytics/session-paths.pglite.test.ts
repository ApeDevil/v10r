import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { events, sessions } from '#lib/server/db/schema/analytics/index.ts';
import { user } from '#lib/server/db/schema/auth/_better-auth.ts';

let testClient: PGlite;

vi.mock('#lib/server/db/index.ts', async () => {
	const { createTestDb } = await import('#lib/server/test/db.ts');
	const { db, client } = await createTestDb();
	testClient = client;
	return { db };
});

const { db } = await import('#lib/server/db/index.ts');
const { getFunnelSteps, getTopTransitions } = await import('#lib/server/db/analytics/aggregations.ts');

afterAll(async () => {
	await testClient?.close();
});

beforeEach(async () => {
	await db.delete(events);
	await db.delete(sessions);
	await db.insert(user).values({ id: 'admin', name: 'A', email: 'a@example.com' }).onConflictDoNothing();
});

const HOUR_AGO = Date.now() - 60 * 60 * 1000;

async function visit(
	id: string,
	paths: string[],
	options: { confirmed?: boolean; debugOwnerId?: string; startedAt?: number } = {},
) {
	const { confirmed = true, debugOwnerId, startedAt = HOUR_AGO } = options;
	const at = new Date(startedAt);
	await db.insert(sessions).values({
		id,
		visitorId: `v_${id}`,
		pageCount: paths.length,
		entryPath: paths[0] ?? '/',
		startedAt: at,
		humanConfirmedAt: confirmed ? at : null,
		debugOwnerId,
	});
	const rows = paths.map((path, i) => ({
		sessionId: id,
		visitorId: `v_${id}`,
		eventType: 'pageview' as const,
		path,
		timestamp: new Date(startedAt + i * 1000),
	}));
	await db.insert(events).values(rows.reverse());
}

const STEPS = ['/', '/docs', '/signup'].map((path) => ({ label: path, path }));
const funnelCounts = async (days = 7) => (await getFunnelSteps(days, STEPS)).map((step) => step.count);

describe('getFunnelSteps', () => {
	it('counts a session once per step, however often it reloads one', async () => {
		await visit('a', ['/', '/docs', '/docs', '/docs', '/signup']);
		await visit('b', ['/', '/', '/docs']);
		await visit('c', ['/']);
		const steps = await getFunnelSteps(7, STEPS);
		expect(steps.map((step) => step.count)).toEqual([3, 2, 1]);
		expect(steps.map((step) => step.rate)).toEqual([100, 67, 33]);
	});

	it('counts a step only after every step before it, so a later step never exceeds an earlier one', async () => {
		await visit('inOrder', ['/', '/blog', '/docs', '/signup']);
		await visit('straightToSignup', ['/signup']);
		await visit('backwards', ['/signup', '/docs', '/']);
		await visit('skipsDocs', ['/', '/signup']);
		await visit('returns', ['/docs', '/', '/docs']);
		expect(await funnelCounts()).toEqual([4, 2, 1]);
	});

	it('answers an empty funnel without a query', async () => {
		expect(await getFunnelSteps(7, [])).toEqual([]);
	});

	it('leaves out unconfirmed, debug-owned and out-of-window sessions', async () => {
		await visit('crawler', ['/', '/docs', '/signup'], { confirmed: false });
		await visit('operator', ['/', '/docs', '/signup'], { debugOwnerId: 'admin' });
		await visit('old', ['/', '/docs', '/signup'], { startedAt: Date.now() - 8 * 86_400_000 });
		expect(await funnelCounts()).toEqual([0, 0, 0]);
		expect((await getFunnelSteps(7, STEPS)).every((step) => step.rate === 0)).toBe(true);
	});
});

describe('getTopTransitions', () => {
	it('follows each session in time order and never joins two visitors into one path', async () => {
		await visit('a', ['/', '/docs', '/signup']);
		await visit('b', ['/', '/docs']);
		await visit('c', ['/blog', '/']);
		expect(await getTopTransitions(7)).toEqual(
			expect.arrayContaining([
				{ source: '/', target: '/docs', count: 2 },
				{ source: '/docs', target: '/signup', count: 1 },
				{ source: '/blog', target: '/', count: 1 },
			]),
		);
		expect(await getTopTransitions(7)).toHaveLength(3);
	});

	it('drops a reload and leaves out unconfirmed and debug-owned sessions', async () => {
		await visit('a', ['/', '/', '/docs']);
		await visit('crawler', ['/a', '/b'], { confirmed: false });
		await visit('operator', ['/a', '/b'], { debugOwnerId: 'admin' });
		expect(await getTopTransitions(7)).toEqual([{ source: '/', target: '/docs', count: 1 }]);
	});
});
