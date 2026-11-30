/**
 * Art 17 erasure against the foreign keys that do NOT cascade.
 *
 * A bare `DELETE FROM auth.user` raises 23503 for any user who ever wrote a post, issued or
 * resolved a grant, or commented. These tests pin the transaction that makes erasure complete:
 * historical actors become `erased` (never another admin), comments go, folders empty first.
 *
 * Real PGlite (not mocks) so the actual RESTRICT/CASCADE evaluation order is exercised —
 * mocked FKs would prove nothing here. Only the two out-of-band sweeps (R2, Neo4j) are
 * stubbed, so the assertions are purely about the relational path.
 */
import type { PGlite } from '@electric-sql/pglite';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { user } from '#lib/server/db/schema/auth/_better-auth.ts';
import { grant } from '#lib/server/db/schema/auth/grant.ts';
import { grantRequest } from '#lib/server/db/schema/auth/grant-request.ts';
import { asset } from '#lib/server/db/schema/blog/asset.ts';
import { assetFolder } from '#lib/server/db/schema/blog/asset-folder.ts';
import { comment } from '#lib/server/db/schema/blog/comment.ts';
import { post } from '#lib/server/db/schema/blog/post.ts';
import { postFolder } from '#lib/server/db/schema/blog/post-folder.ts';
import { publishedRevision } from '#lib/server/db/schema/blog/published-revision.ts';
import { revision } from '#lib/server/db/schema/blog/revision.ts';
import { file as deskFile } from '#lib/server/db/schema/desk/file.ts';
import { folder as deskFolder } from '#lib/server/db/schema/desk/folder.ts';
import { chunk } from '#lib/server/db/schema/retrieval/chunk.ts';
import { collection } from '#lib/server/db/schema/retrieval/collection.ts';
import { corpusMap } from '#lib/server/db/schema/retrieval/corpus-map.ts';
import { document } from '#lib/server/db/schema/retrieval/document.ts';
import { embeddingModel } from '#lib/server/db/schema/retrieval/embedding-model.ts';

let testClient: PGlite;

vi.mock('#lib/server/db/index.ts', async () => {
	const { createTestDb } = await import('#lib/server/test/db.ts');
	const { db, client } = await createTestDb();
	testClient = client;
	return { db };
});

// The two best-effort sweeps are out of scope here — and left real they attempt a live
// Neo4j/R2 connection on every case.
vi.mock('#lib/server/graph/retrieval/mutations.ts', () => ({ deleteUserGraph: async () => {} }));
vi.mock('#lib/server/store/index.ts', () => ({ s3: null, BUCKET: '' }));
vi.mock('#lib/server/store/image.ts', () => ({ deleteImagemetaObject: async () => {} }));

const { db } = await import('#lib/server/db/index.ts');
const { deleteUserData } = await import('./mutations');

afterAll(async () => {
	await testClient?.close();
});

const ADMIN_1 = 'usr_admin1';
const ADMIN_2 = 'usr_admin2';
const AUTHOR = 'usr_author';

/** Delete children before parents — the RESTRICT FKs under test block a plain user wipe. */
async function wipe() {
	await db.delete(comment);
	await db.delete(publishedRevision);
	await db.delete(revision);
	await db.delete(post);
	await db.delete(postFolder);
	await db.delete(asset);
	await db.delete(assetFolder);
	await db.delete(deskFile);
	await db.delete(deskFolder);
	await db.delete(grantRequest);
	await db.delete(grant);
	await db.delete(corpusMap);
	await db.delete(collection);
	await db.delete(chunk);
	await db.delete(document);
	await db.delete(embeddingModel);
	await db.delete(user);
}

async function seedUsers(ids: string[]) {
	await db.insert(user).values(ids.map((id) => ({ id, name: id, email: `${id}@example.com` })));
}

/** A post plus the published_revision row that a comment's composite FK requires. */
async function seedPost(postId: string, authorId: string, slug: string) {
	await db.insert(post).values({ id: postId, slug, authorId, status: 'published' });
	await db.insert(revision).values({
		id: `rev_${postId}`,
		postId,
		authorId,
		revisionNumber: 1,
		title: 'T',
		markdown: '# body',
		locale: 'en',
		contentHash: 'hash1',
	});
	await db.insert(publishedRevision).values({ postId, locale: 'en', revisionId: `rev_${postId}` });
}

beforeEach(async () => {
	await wipe();
	vi.stubEnv('ADMIN_USER_ID', `${ADMIN_1},${ADMIN_2}`);
});

afterEach(() => {
	vi.unstubAllEnvs();
});

// the ordinary case: an author with every non-cascading reference

describe('deleteUserData — erases historical actors, deletes what is theirs alone', () => {
	it('erases a user who authored a post, issued and revoked grants, resolved a request, and commented', async () => {
		await seedUsers([ADMIN_1, ADMIN_2, AUTHOR]);
		await seedPost('pst_1', AUTHOR, 'my-post');
		await db.insert(grant).values([
			{ id: 'grt_1', userId: ADMIN_2, kind: 'blog-author', grantedBy: AUTHOR },
			{
				id: 'grt_2',
				userId: ADMIN_1,
				kind: 'blog-author',
				grantedBy: ADMIN_2,
				revokedAt: new Date(),
				revokedBy: AUTHOR,
				revokedByAttribution: 'known',
			},
		]);
		await db.insert(grantRequest).values({
			id: 'grq_1',
			userId: ADMIN_2,
			kind: 'blog-author',
			status: 'approved',
			resolvedAt: new Date(),
			resolvedBy: AUTHOR,
			resolvedByAttribution: 'known',
		});
		await db.insert(comment).values({
			id: 'cmt_1',
			postId: 'pst_1',
			locale: 'en',
			authorId: AUTHOR,
			body: 'my own words',
			clientNonce: 'n1',
		});

		await expect(deleteUserData(AUTHOR)).resolves.toBeUndefined();

		// The article survives with an erased byline. No admin is named as its author.
		const [postRow] = await db.select().from(post).where(eq(post.id, 'pst_1'));
		expect(postRow).toMatchObject({ authorId: null, authorAttribution: 'erased' });
		const [revisionRow] = await db.select().from(revision).where(eq(revision.id, 'rev_pst_1'));
		expect(revisionRow).toMatchObject({ authorId: null, authorAttribution: 'erased' });

		// The grants are acts on other accounts: they survive, their actor reads as erased.
		const [granted] = await db.select().from(grant).where(eq(grant.id, 'grt_1'));
		expect(granted).toMatchObject({ userId: ADMIN_2, grantedBy: null, grantedByAttribution: 'erased' });
		const [revoked] = await db.select().from(grant).where(eq(grant.id, 'grt_2'));
		expect(revoked).toMatchObject({ grantedBy: ADMIN_2, revokedBy: null, revokedByAttribution: 'erased' });
		const [request] = await db.select().from(grantRequest).where(eq(grantRequest.id, 'grq_1'));
		expect(request).toMatchObject({ status: 'approved', resolvedBy: null, resolvedByAttribution: 'erased' });

		// The comment is the user's own speech — Art 17 takes it.
		expect(await db.select().from(comment)).toHaveLength(0);
		expect(await db.select().from(user).where(eq(user.id, AUTHOR))).toHaveLength(0);
	});

	it('never hands anything to another admin, and erases the only configured admin', async () => {
		vi.stubEnv('ADMIN_USER_ID', 'usr_only');
		await seedUsers(['usr_only', ADMIN_2]);
		await seedPost('pst_3', 'usr_only', 'only-post');
		await db.insert(grant).values({ id: 'grt_3', userId: ADMIN_2, kind: 'blog-author', grantedBy: 'usr_only' });

		await expect(deleteUserData('usr_only')).resolves.toBeUndefined();

		const [postRow] = await db.select().from(post).where(eq(post.id, 'pst_3'));
		expect(postRow).toMatchObject({ authorId: null, authorAttribution: 'erased' });
		const [grantRow] = await db.select().from(grant).where(eq(grant.id, 'grt_3'));
		expect(grantRow).toMatchObject({ grantedBy: null, grantedByAttribution: 'erased' });
		expect(await db.select().from(user).where(eq(user.id, 'usr_only'))).toHaveLength(0);
	});

	it('empties every folder before the folders cascade away', async () => {
		await seedUsers([AUTHOR]);
		await db.insert(deskFolder).values({ id: 'fld_1', userId: AUTHOR, name: 'f' });
		await db.insert(deskFile).values([
			{ id: 'fil_1', userId: AUTHOR, type: 'markdown', folderId: 'fld_1' },
			{ id: 'fil_2', userId: AUTHOR, type: 'markdown', folderId: 'fld_1', deletedAt: new Date() },
		]);
		await db.insert(postFolder).values({ id: 'pfd_1', userId: AUTHOR, name: 'p' });
		await db.insert(post).values({ id: 'pst_4', slug: 'in-folder', authorId: AUTHOR, folderId: 'pfd_1' });
		await db.insert(assetFolder).values({ id: 'afd_1', userId: AUTHOR, name: 'a' });
		await db.insert(asset).values({
			id: 'ast_1',
			uploaderId: AUTHOR,
			fileName: 'a.png',
			mimeType: 'image/png',
			fileSize: 1,
			storageKey: 'k1',
			folderId: 'afd_1',
		});

		await expect(deleteUserData(AUTHOR)).resolves.toBeUndefined();

		expect(await db.select().from(deskFile)).toHaveLength(0);
		const [postRow] = await db.select().from(post).where(eq(post.id, 'pst_4'));
		expect(postRow).toMatchObject({ authorId: null, folderId: null, authorAttribution: 'erased' });
		const [assetRow] = await db.select().from(asset).where(eq(asset.id, 'ast_1'));
		expect(assetRow).toMatchObject({ uploaderId: null, folderId: null });
	});
});

// the probe: retrieval-active user — every retrieval row cascades from the user

describe('deleteUserData — retrieval-active user', () => {
	it('erases a user with a collection, its corpus map and their own chunks', async () => {
		await seedUsers([ADMIN_1, ADMIN_2, AUTHOR]);
		await db.insert(embeddingModel).values({
			id: 'emb_1',
			provider: 'google',
			modelName: 'text-embedding-004',
			dimensions: 1536,
		});
		await db.insert(document).values({
			id: 'doc_1',
			userId: AUTHOR,
			title: 'Notes',
			source: 'desk',
			contentHash: 'dh1',
			status: 'ready',
			// Never mirrored. A legacy (null) or mirrored document with no graph configured
			// refuses instead: see erasure-fence.pglite.test.ts.
			graphMirror: 'skipped',
		});
		await db.insert(chunk).values({
			id: 'chk_1',
			documentId: 'doc_1',
			userId: AUTHOR,
			level: 'paragraph',
			position: 0,
			content: 'chunk body',
			tokenCount: 2,
			contentHash: 'ch1',
			embeddingModelId: 'emb_1',
		});
		await db.insert(collection).values({ id: 'col_1', userId: AUTHOR, name: 'Notes' });
		await db.insert(corpusMap).values({
			id: 'map_1',
			userId: AUTHOR,
			collectionId: 'col_1',
			title: 'Notes map',
			body: 'map body',
		});

		await expect(deleteUserData(AUTHOR)).resolves.toBeUndefined();

		expect(await db.select().from(user).where(eq(user.id, AUTHOR))).toHaveLength(0);
		expect(await db.select().from(corpusMap)).toHaveLength(0);
		expect(await db.select().from(collection)).toHaveLength(0);
		expect(await db.select().from(chunk)).toHaveLength(0);
		expect(await db.select().from(document)).toHaveLength(0);
	});
});
