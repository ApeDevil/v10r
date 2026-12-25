import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { deviceSignIn, oauthClient, user } from '#lib/server/db/schema/auth/index.ts';
import { feedback } from '#lib/server/db/schema/feedback/index.ts';
import { crossDeviceChallenge } from '#lib/server/db/schema/showcase/cross-device.ts';
import { optionalParentEndings } from './coverage.fixture';

let testClient: PGlite;

vi.mock('#lib/server/db/index.ts', async () => {
	const { createTestDb } = await import('#lib/server/test/db.ts');
	const { db, client } = await createTestDb();
	testClient = client;
	return { db };
});
vi.mock('#lib/server/graph/retrieval/mutations.ts', () => ({ deleteUserGraph: async () => {} }));
vi.mock('#lib/server/store/index.ts', () => ({ s3: null, BUCKET: '' }));
vi.mock('#lib/server/store/image.ts', () => ({ deleteImagemetaObject: async () => {} }));

const { db } = await import('#lib/server/db/index.ts');
const { jobs } = await import('#lib/server/jobs/index.ts');
const { deleteUserData } = await import('#lib/server/privacy/mutations.ts');
const { purgeClosedFeedback } = await import('#lib/server/feedback/index.ts');

const DAY_MS = 86_400_000;
const inDays = (days: number) => new Date(Date.now() + days * DAY_MS);
const OWNER = 'usr_owner';
const EXPIRED = 'expired';
const CURRENT = 'current';

type Endings = typeof optionalParentEndings;
type OfKind<K extends string> = {
	[N in keyof Endings]: Endings[N]['kind'] extends K ? N : never;
}[keyof Endings];

const sweptRows: Record<OfKind<'swept'>, { insert: () => Promise<unknown>; remaining: () => Promise<string[]> }> = {
	'auth.device_sign_in': {
		insert: () =>
			db.insert(deviceSignIn).values(
				[EXPIRED, CURRENT].map((id, slot) => ({
					id,
					slot,
					codeDigest: `code_${id}`,
					browserDigest: `browser_${id}`,
					requesterDevice: 'Firefox on Linux',
					expiresAt: id === EXPIRED ? inDays(-2) : inDays(1),
				})),
			),
		remaining: async () => (await db.select({ id: deviceSignIn.id }).from(deviceSignIn)).map((r) => r.id),
	},
	'showcase.cross_device_challenge': {
		insert: () =>
			db.insert(crossDeviceChallenge).values(
				[EXPIRED, CURRENT].map((id) => ({
					id,
					ceremony: 'authentication',
					challenge: `challenge_${id}`,
					expiresAt: id === EXPIRED ? inDays(-1) : inDays(1),
				})),
			),
		remaining: async () =>
			(await db.select({ id: crossDeviceChallenge.id }).from(crossDeviceChallenge)).map((r) => r.id),
	},
};

beforeEach(async () => {
	vi.stubEnv('ADMIN_USER_ID', 'usr_admin');
	await db.delete(deviceSignIn);
	await db.delete(crossDeviceChallenge);
	await db.delete(oauthClient);
	await db.delete(feedback);
	await db.delete(user);
	await db.insert(user).values({ id: OWNER, name: 'Owner', email: 'owner@example.com' });
});

afterAll(async () => {
	vi.unstubAllEnvs();
	await testClient?.close();
});

describe('a row without its optional parent', () => {
	it.each(
		Object.keys(sweptRows) as OfKind<'swept'>[],
	)('%s: outlives an erasure and ends with the declared job', async (name) => {
		const { insert, remaining } = sweptRows[name];
		await insert();
		await deleteUserData(OWNER);
		expect((await remaining()).sort()).toEqual([CURRENT, EXPIRED]);
		await jobs[optionalParentEndings[name].job]?.execute();
		expect(await remaining()).toEqual([CURRENT]);
	});

	it('auth.oauth_client: an erasure ends the owned client and leaves the ownerless one', async () => {
		await db.insert(oauthClient).values(
			[OWNER, null].map((userId) => ({
				id: userId ? 'owned' : 'ownerless',
				clientId: userId ? 'owned' : 'ownerless',
				redirectUris: ['https://client.example/callback'],
				createdAt: inDays(-1000),
				userId,
			})),
		);
		await deleteUserData(OWNER);
		await jobs['session-cleanup']?.execute();
		expect((await db.select({ id: oauthClient.id }).from(oauthClient)).map((r) => r.id)).toEqual(['ownerless']);
	});

	it('feedback.feedback: an admin purge ends an old closed row; an open one stays however old', async () => {
		const anonymous = (id: string) => ({
			id,
			subject: id,
			body: id,
			nonce: id,
			submittedAt: inDays(-1000),
			statusChangedAt: inDays(-1000),
		});
		await db
			.insert(feedback)
			.values([
				{ ...anonymous('closed'), status: 'closed', closeReason: 'rejected' },
				anonymous('open'),
				{ ...anonymous('owned'), userId: OWNER },
			]);
		await deleteUserData(OWNER);
		const ids = async () => (await db.select({ id: feedback.id }).from(feedback)).map((r) => r.id).sort();
		expect(await ids()).toEqual(['closed', 'open']);
		await purgeClosedFeedback({ actorId: 'usr_admin', actorEmail: 'admin@example.com', ipAddress: null });
		expect(await ids()).toEqual(['open']);
	});
});
