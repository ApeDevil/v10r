import type { PGlite } from '@electric-sql/pglite';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { user } from '#lib/server/db/schema/auth/_better-auth.ts';
import { oauthClient, oauthConsent } from '#lib/server/db/schema/auth/oauth-provider.ts';
import { makeUser } from '#lib/server/test/fixtures.ts';

const READER = makeUser({ id: 'reader-with-applications' });
const [CONNECTED, WITHDRAWN] = ['connected-application', 'withdrawn-application'];

let testClient: PGlite;
vi.mock('#lib/server/db/index.ts', async () => {
	const { createTestDb } = await import('#lib/server/test/db.ts');
	const { db, client } = await createTestDb();
	testClient = client;
	return { db };
});
vi.mock('#lib/server/auth/index.ts', () => ({
	auth: { api: { getJwks: vi.fn() } },
	siteUrl: new URL('https://www.v10r.test'),
}));
vi.mock('@better-auth/core/oauth2', async (importOriginal) => ({
	...(await importOriginal<object>()),
	verifyAccessTokenRequest: async ({ authorizationHeader }: { authorizationHeader: string }) => ({
		sub: READER.id,
		azp: authorizationHeader.replace('Bearer ', ''),
		scope: 'mcp:3d:use',
	}),
}));

const { db } = await import('#lib/server/db/index.ts');
const { verifyResourceAccess } = await import('#lib/server/auth/resource-access.ts');
const { MCP_3D_SERVICE } = await import('#lib/server/auth/protected-mcp-services.ts');

const callFrom = (application: string) =>
	verifyResourceAccess(
		new Request('https://www.v10r.test/api/mcp/3d', {
			method: 'POST',
			headers: { authorization: `Bearer ${application}` },
		}),
		MCP_3D_SERVICE,
	);
const statusOf = async (application: string) => {
	const access = await callFrom(application);
	return access.ok ? 200 : access.response.status;
};

describe('a verified token whose access was withdrawn', () => {
	beforeAll(async () => {
		await db.insert(user).values(READER);
		await db.insert(oauthClient).values(
			[CONNECTED, WITHDRAWN].map((clientId) => ({
				id: clientId,
				clientId,
				redirectUris: ['http://127.0.0.1/callback'],
			})),
		);
		await db.insert(oauthConsent).values({
			id: 'consent-connected',
			userId: READER.id,
			clientId: CONNECTED,
			scopes: [MCP_3D_SERVICE.scope],
			createdAt: new Date(),
			updatedAt: new Date(),
		});
	});
	afterEach(() => vi.restoreAllMocks());
	afterAll(async () => {
		await testClient?.close();
	});

	it('is refused although another application of the same user is still connected', async () => {
		expect(await statusOf(CONNECTED)).toBe(200);
		expect(await statusOf(WITHDRAWN)).toBe(401);
	});

	it('is refused as unavailable when the withdrawal cannot be checked', async () => {
		vi.spyOn(db, 'select').mockImplementation(() => {
			throw new Error('database unreachable');
		});
		expect(await statusOf(CONNECTED)).toBe(503);
	});
});
