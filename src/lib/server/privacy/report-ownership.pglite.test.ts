import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { comment, post, publishedRevision, revision } from '#lib/server/db/schema/blog/index.ts';
import { oauthClient, oauthConsent, user } from '#lib/server/db/schema/index.ts';

let testClient: PGlite;

vi.mock('#lib/server/db/index.ts', async () => {
	const { createTestDb } = await import('#lib/server/test/db.ts');
	const { db, client } = await createTestDb();
	testClient = client;
	return { db };
});

const { db } = await import('#lib/server/db/index.ts');
const { collectUserData } = await import('./report');

const NEIGHBOUR = 'usr_neighbour';
const REQUESTER = 'usr_requester';
const COMMENT = 'words of the neighbour';
const APPLICATION = 'application of the neighbour';

beforeAll(async () => {
	await db.insert(user).values([NEIGHBOUR, REQUESTER].map((id) => ({ id, name: id, email: `${id}@example.com` })));

	const thread = { postId: 'pst_shared', locale: 'en' };
	await db.insert(post).values({ id: thread.postId, slug: 'shared', authorId: NEIGHBOUR, status: 'published' });
	await db.insert(revision).values({
		...thread,
		id: 'rev_shared',
		authorId: NEIGHBOUR,
		revisionNumber: 1,
		title: 'Shared',
		markdown: 'text',
		contentHash: 'hash',
	});
	await db.insert(publishedRevision).values({ ...thread, revisionId: 'rev_shared' });
	await db
		.insert(comment)
		.values({ ...thread, id: 'cmt_neighbour', authorId: NEIGHBOUR, body: COMMENT, clientNonce: 'nonce' });

	const now = new Date();
	await db.insert(oauthClient).values({
		id: 'client',
		clientId: 'client',
		name: APPLICATION,
		redirectUris: ['https://client.example/callback'],
		createdAt: now,
	});
	await db.insert(oauthConsent).values({
		id: 'consent',
		clientId: 'client',
		userId: NEIGHBOUR,
		scopes: ['openid'],
		createdAt: now,
		updatedAt: now,
	});
});

afterAll(async () => {
	await testClient?.close();
});

describe('the personal data report belongs to one person', () => {
	it('gives comments and connected applications to their owner and to nobody else', async () => {
		const own = await collectUserData(NEIGHBOUR);
		expect(own.blogComments.data?.items.map(({ body }) => body)).toEqual([COMMENT]);
		expect(own.applicationAuthorizations.data?.map(({ declaredName }) => declaredName)).toEqual([APPLICATION]);

		const foreign = await collectUserData(REQUESTER);
		expect(foreign.blogComments.data).toEqual({ count: 0, items: [] });
		expect(foreign.applicationAuthorizations.data).toEqual([]);
	});

	it('asks the database for the named account in every read', async () => {
		const query = vi.spyOn(testClient, 'query');
		await collectUserData(REQUESTER);
		const reads = query.mock.calls.filter(([statement]) => /\bfrom "/i.test(String(statement)));
		expect(reads.length).toBeGreaterThan(15);
		expect(reads.filter(([, values]) => !values?.includes(REQUESTER)).map(([statement]) => statement)).toEqual([]);
	});
});
