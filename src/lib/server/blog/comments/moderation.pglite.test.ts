import type { PGlite } from '@electric-sql/pglite';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { user } from '#lib/server/db/schema/auth/_better-auth.ts';
import { comment, post, publishedRevision, revision } from '#lib/server/db/schema/blog/index.ts';
import { makeUser } from '#lib/server/test/fixtures.ts';

let testClient: PGlite;

vi.mock('#lib/server/db/index.ts', async () => {
	const { createTestDb } = await import('#lib/server/test/db.ts');
	const { db, client } = await createTestDb();
	testClient = client;
	return { db };
});
vi.mock('#lib/server/admin/audit.ts', () => ({ recordAuditEvent: vi.fn() }));

const { db } = await import('#lib/server/db/index.ts');
const {
	CommentEditWindowExpiredError,
	CommentHiddenError,
	CommentNotFoundError,
	CommentNotOwnedError,
	CommentOnUnpublishedError,
	createComment,
	editOwnComment,
	hideComment,
	listComments,
	listForModeration,
	removeComment,
	softDeleteOwnComment,
	unhideComment,
} = await import('./index');

const AUTHOR = 'usr_reader';
const OTHER = 'usr_other';
const moderator = { id: OTHER, email: 'other@test.local' };
const thread = { postId: 'pst_1', locale: 'en' };
let nonce = 0;

const write = (body = 'Hello', overrides = {}) =>
	createComment({ ...thread, authorId: AUTHOR, body, clientNonce: `nonce-${++nonce}`, ...overrides });
const row = async (id: string) => (await db.select().from(comment).where(eq(comment.id, id)))[0];
const idsFor = async (viewerId?: string) =>
	(await listComments({ ...thread, viewerId })).items.map((entry) => entry.id);

beforeAll(async () => {
	await db.insert(user).values([makeUser({ id: AUTHOR, email: 'reader@test.local' }), makeUser(moderator)]);
	await db.insert(post).values({ id: thread.postId, slug: 'post', authorId: OTHER, status: 'published' });
	await db.insert(revision).values({
		id: 'rev_1',
		...thread,
		revisionNumber: 1,
		title: 'Post',
		markdown: 'x',
		contentHash: 'hash',
		authorId: OTHER,
	});
	await db.insert(publishedRevision).values({ ...thread, revisionId: 'rev_1' });
});

beforeEach(async () => {
	await db.delete(comment);
	await db.update(post).set({ status: 'published', deletedAt: null });
});

afterAll(async () => {
	await testClient?.close();
});

describe('writing a comment', () => {
	it('stores one row for a repeated nonce', async () => {
		const first = await write('Once', { clientNonce: 'same' });
		const again = await write('Twice', { clientNonce: 'same' });
		expect(again).toEqual({ id: first.id, idempotentReplay: true });
		expect((await row(first.id)).body).toBe('Once');
	});

	it.each([
		['a locale the post is not published in', { locale: 'de' }, {}],
		['an archived post', {}, { status: 'archived' as const }],
		['a deleted post', {}, { deletedAt: new Date() }],
	])('is refused on %s', async (_case, params, state) => {
		if (Object.keys(state).length > 0) await db.update(post).set(state);
		await expect(write('Hello', params)).rejects.toThrow(CommentOnUnpublishedError);
	});

	it('shows no thread once the post is offline', async () => {
		await write();
		await db.update(post).set({ status: 'archived' });
		expect(await listComments(thread)).toEqual({ items: [], nextCursor: null, crossLocaleTotals: {} });
	});
});

describe('the author', () => {
	it('edits only an own, visible comment inside the window', async () => {
		const { id } = await write();
		await editOwnComment({ commentId: id, authorId: AUTHOR, body: 'Better' });
		expect(await row(id)).toMatchObject({ body: 'Better', editedAt: expect.any(Date) });
		await expect(editOwnComment({ commentId: id, authorId: OTHER, body: 'x' })).rejects.toThrow(CommentNotOwnedError);
		await expect(editOwnComment({ commentId: 'cmt_none', authorId: AUTHOR, body: 'x' })).rejects.toThrow(
			CommentNotFoundError,
		);
		await db.update(comment).set({ createdAt: new Date(Date.now() - 6 * 60_000) });
		await expect(editOwnComment({ commentId: id, authorId: AUTHOR, body: 'x' })).rejects.toThrow(
			CommentEditWindowExpiredError,
		);
		expect((await row(id)).body).toBe('Better');
	});

	it('cannot write over a comment removed while the edit was on its way', async () => {
		const { id } = await write();
		await Promise.allSettled([
			editOwnComment({ commentId: id, authorId: AUTHOR, body: 'Rude again' }),
			removeComment({ commentId: id, actor: moderator }),
		]);
		expect(await row(id)).toMatchObject({ status: 'removed', body: '[removed]' });
		await expect(editOwnComment({ commentId: id, authorId: AUTHOR, body: 'x' })).rejects.toThrow(CommentHiddenError);
	});

	it('deletes only an own comment, once', async () => {
		const { id } = await write();
		await expect(softDeleteOwnComment({ commentId: id, authorId: OTHER })).rejects.toThrow(CommentNotOwnedError);
		await softDeleteOwnComment({ commentId: id, authorId: AUTHOR });
		await expect(softDeleteOwnComment({ commentId: id, authorId: AUTHOR })).rejects.toThrow(CommentNotFoundError);
		expect(await idsFor(AUTHOR)).toEqual([]);
	});
});

describe('moderation', () => {
	it('hides a comment from everyone but its author, and brings it back', async () => {
		const { id } = await write();
		await hideComment({ commentId: id, actor: moderator, reason: 'spam' });
		expect([await idsFor(), await idsFor(OTHER), await idsFor(AUTHOR)]).toEqual([[], [], [id]]);
		await unhideComment({ commentId: id, actor: moderator });
		expect(await idsFor()).toEqual([id]);
	});

	it('never brings a removed comment back, by unhiding it or by hiding it first', async () => {
		const { id } = await write();
		await removeComment({ commentId: id, actor: moderator });
		await expect(unhideComment({ commentId: id, actor: moderator })).rejects.toThrow(CommentNotFoundError);
		await expect(hideComment({ commentId: id, actor: moderator })).rejects.toThrow(CommentNotFoundError);
		expect(await row(id)).toMatchObject({ status: 'removed', body: '[removed]' });
		expect(await idsFor()).toEqual([]);
	});

	it('searches bodies literally', async () => {
		await write('100% sure');
		await write('100 cats');
		expect((await listForModeration({ q: '100%' })).total).toBe(1);
	});
});
