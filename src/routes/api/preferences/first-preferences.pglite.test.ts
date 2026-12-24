import type { PGlite } from '@electric-sql/pglite';
import { eq } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { user } from '#lib/server/db/schema/auth/_better-auth.ts';
import { userPreferences } from '#lib/server/db/schema/personalization/user-preferences.ts';
import { generateRandomStyle } from '#lib/styles/random/index.ts';

let testClient: PGlite;

vi.mock('#lib/server/db/index.ts', async () => {
	const { createTestDb } = await import('#lib/server/test/db.ts');
	const { db, client } = await createTestDb();
	testClient = client;
	return { db };
});
vi.mock('#lib/server/http/rate-limit.ts', () => ({
	createLimiter: () => ({ limit: async () => ({ success: true, reset: 0 }) }),
	rateLimitResponse: () => new Response(null, { status: 429 }),
}));

const { db } = await import('#lib/server/db/index.ts');
const { getPreferences } = await import('#lib/server/db/preferences/queries.ts');
const { consumeTransparencyMarker } = await import('#lib/server/db/preferences/mutations.ts');
const { saveStyleToDb } = await import('#lib/server/style/persist.ts');
const { POST } = await import('./+server');

const OWNER = 'owner-preferences';
const NEIGHBOUR = 'neighbour-preferences';

const save = (userId: string, preferences: unknown) =>
	POST({
		locals: { user: { id: userId }, session: { id: `session-${userId}` } },
		request: new Request('http://localhost/api/preferences', { method: 'POST', body: JSON.stringify(preferences) }),
	} as never) as Promise<Response>;

beforeEach(async () => {
	await db.delete(user);
	await db.insert(user).values([
		{ id: OWNER, name: 'Owner', email: 'owner@example.test' },
		{ id: NEIGHBOUR, name: 'Neighbour', email: 'neighbour@example.test' },
	]);
});

afterAll(async () => {
	await testClient?.close();
});

describe('POST /api/preferences for an account without a preferences row', () => {
	it('keeps the saved value and leaves the rest at the defaults', async () => {
		expect((await save(OWNER, { sidebarWidth: 300 })).status).toBe(204);
		expect(await getPreferences(OWNER)).toMatchObject({
			sidebarWidth: 300,
			theme: 'system',
			locale: 'en',
			transparencySeenAt: null,
		});
	});

	it('merges concurrent first writes of different fields into one row', async () => {
		const answers = await Promise.all([save(OWNER, { theme: 'dark' }), save(OWNER, { sidebarWidth: 280 })]);
		expect(answers.map(({ status }) => status)).toEqual([204, 204]);
		const rows = await db.select().from(userPreferences).where(eq(userPreferences.userId, OWNER));
		expect(rows).toHaveLength(1);
		expect(rows[0]).toMatchObject({ theme: 'dark', sidebarWidth: 280 });
	});

	it('changes only the fields a later write names', async () => {
		await save(OWNER, { theme: 'dark', sidebarWidth: 280 });
		await save(OWNER, { theme: 'light' });
		expect(await getPreferences(OWNER)).toMatchObject({ theme: 'light', sidebarWidth: 280 });
	});

	it('never touches another account', async () => {
		await save(NEIGHBOUR, { theme: 'light', sidebarWidth: 200 });
		const before = await getPreferences(NEIGHBOUR);
		await save(OWNER, { theme: 'dark', sidebarWidth: 300, userId: NEIGHBOUR });
		expect(await getPreferences(NEIGHBOUR)).toEqual(before);
		expect(await getPreferences(OWNER)).toMatchObject({ theme: 'dark', sidebarWidth: 300 });
	});

	it('does not answer success when nothing can be stored', async () => {
		await expect(save('deleted-account', { theme: 'dark' })).rejects.toThrow();
		expect(await getPreferences('deleted-account')).toBeNull();
	});

	it('stores nothing for a refused value', async () => {
		expect((await save(OWNER, { sidebarWidth: 9999 })).status).toBeGreaterThanOrEqual(400);
		expect(await getPreferences(OWNER)).toBeNull();
	});

	it('leaves the first-visit transparency marker to be consumed once', async () => {
		await save(OWNER, { theme: 'dark' });
		expect(await consumeTransparencyMarker(OWNER)).toBe(true);
		await save(OWNER, { theme: 'light' });
		expect(await consumeTransparencyMarker(OWNER)).toBe(false);
	});

	it('keeps a first style choice too', async () => {
		const { paletteId, typographyId, radiusId } = generateRandomStyle();
		await saveStyleToDb(OWNER, { paletteId, typographyId, radiusId });
		expect(await getPreferences(OWNER)).toMatchObject({ paletteId, typographyId, radiusId });
	});
});
