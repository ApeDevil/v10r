import type { PGlite } from '@electric-sql/pglite';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DockLayoutState } from '#lib/desk/layout.types.ts';
import { user } from '#lib/server/db/schema/auth/_better-auth.ts';
import { deskWorkspace, deskWorkspaceActive } from '#lib/server/db/schema/desk/index.ts';
import { makeUser } from '#lib/server/test/fixtures.ts';

let testClient: PGlite;
let signedInAs = 'user-ada';

vi.mock('#lib/server/db/index.ts', async () => {
	const { createTestDb } = await import('#lib/server/test/db.ts');
	const { db, client } = await createTestDb();
	testClient = client;
	return { db };
});
vi.mock('#lib/server/http/guards.ts', () => ({ guardApiUser: () => ({ user: { id: signedInAs } }) }));
vi.mock('#lib/server/http/rate-limit.ts', () => ({
	createLimiter: () => ({ limit: async () => ({ success: true }) }),
	rateLimitResponse: vi.fn(),
}));

const { POST } = await import('./+server');
const { db } = await import('#lib/server/db/index.ts');
const { getActiveWorkspaceId } = await import('#lib/server/db/desk/workspace-queries.ts');

const arrangement = (activeTab: string): DockLayoutState => ({
	version: 1,
	root: { type: 'leaf', id: 'only', tabs: ['io-log', 'preview'], activeTab },
	panels: {},
});

async function leaveDesk(workspaceId: string, activeTab: string): Promise<Response> {
	const body = JSON.stringify({ save: { id: workspaceId, layout: arrangement(activeTab) }, activate: workspaceId });
	const request = new Request('https://example.test/api/desk/workspaces/sync', { method: 'POST', body });
	return POST({ locals: {}, request } as Parameters<typeof POST>[0]);
}

async function storedTab(id: string) {
	const [row] = await db.select().from(deskWorkspace).where(eq(deskWorkspace.id, id));
	return row.layout.root.type === 'leaf' ? row.layout.root.activeTab : null;
}

describe('a Desk arrangement saved on page exit', () => {
	beforeAll(async () => {
		await db.insert(user).values([makeUser({ id: 'user-ada' }), makeUser({ id: 'bob-user' })]);
		await db.insert(deskWorkspace).values([
			{ id: 'wsp_ada', userId: 'user-ada', name: 'Ada', layout: arrangement('io-log'), sortOrder: 0 },
			{ id: 'wsp_bob', userId: 'bob-user', name: 'Bob', layout: arrangement('io-log'), sortOrder: 0 },
		]);
	});
	afterAll(async () => {
		await testClient?.close();
	});
	beforeEach(async () => {
		await db.delete(deskWorkspaceActive);
		await db.insert(deskWorkspaceActive).values({ userId: 'bob-user', workspaceId: 'wsp_bob' });
	});

	it('is stored for the account that owns the workspace', async () => {
		signedInAs = 'user-ada';
		expect((await leaveDesk('wsp_ada', 'preview')).status).toBe(200);
		expect(await storedTab('wsp_ada')).toBe('preview');
		expect(await getActiveWorkspaceId('user-ada')).toBe('wsp_ada');
	});

	it('changes nothing when another account has signed in on this browser since', async () => {
		signedInAs = 'bob-user';
		const before = await storedTab('wsp_ada');
		await expect(leaveDesk('wsp_ada', 'chat')).rejects.toThrow();
		expect(await storedTab('wsp_ada')).toBe(before);
		expect(await getActiveWorkspaceId('bob-user')).toBe('wsp_bob');
	});
});
