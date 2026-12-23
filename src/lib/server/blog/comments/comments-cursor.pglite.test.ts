import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { user } from '#lib/server/db/schema/auth/_better-auth.ts';
import { comment } from '#lib/server/db/schema/blog/comment.ts';
import { post } from '#lib/server/db/schema/blog/post.ts';
import { publishedRevision } from '#lib/server/db/schema/blog/published-revision.ts';
import { revision } from '#lib/server/db/schema/blog/revision.ts';

let testClient: PGlite;

vi.mock('#lib/server/db/index.ts', async () => {
	const { createTestDb } = await import('#lib/server/test/db.ts');
	const { db, client } = await createTestDb();
	testClient = client;
	return { db };
});

const { db } = await import('#lib/server/db/index.ts');
const { listComments } = await import('./queries');

const thread = { postId: 'pst_cursor', locale: 'en' };
const cursorOf = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');

beforeAll(async () => {
	await db.insert(user).values({ id: 'usr_cursor', name: 'Ada', email: 'ada@example.test' });
	await db.insert(post).values({ id: thread.postId, slug: 'cursor', authorId: 'usr_cursor', status: 'published' });
	await db.insert(revision).values({
		id: 'rev_cursor',
		...thread,
		revisionNumber: 1,
		title: 'Cursor',
		markdown: '# Cursor',
		contentHash: 'hash',
		authorId: 'usr_cursor',
	});
	await db.insert(publishedRevision).values({ ...thread, revisionId: 'rev_cursor' });
	await db.insert(comment).values(
		['cmt_1', 'cmt_2', 'cmt_3'].map((id, day) => ({
			id,
			...thread,
			authorId: 'usr_cursor',
			body: id,
			clientNonce: id,
			createdAt: new Date(Date.UTC(2026, 0, day + 1)),
		})),
	);
});

afterAll(async () => {
	await testClient?.close();
});

describe('listComments cursor', () => {
	it('walks the thread page by page without repeating or losing a comment', async () => {
		const seen: string[] = [];
		let cursor: string | undefined;
		do {
			const page = await listComments({ ...thread, limit: 2, cursor });
			seen.push(...page.items.map((item) => item.id));
			cursor = page.nextCursor ?? undefined;
		} while (cursor);
		expect(seen).toEqual(['cmt_3', 'cmt_2', 'cmt_1']);
	});

	it.each([
		['not base64', '%%%'],
		['a date that is not one', cursorOf({ t: 'a', i: 'cmt_2' })],
		['a year the database refuses', cursorOf({ t: '+275760-09-13T00:00:00.000Z', i: 'cmt_2' })],
		['no id', cursorOf({ t: '2026-01-02T00:00:00.000Z' })],
		['an id that is an object', cursorOf({ t: '2026-01-02T00:00:00.000Z', i: { id: 'cmt_2' } })],
		['a NUL in the id', cursorOf({ t: '2026-01-02T00:00:00.000Z', i: '\0' })],
		['null', cursorOf(null)],
	])('reads a forged cursor (%s) as the first page', async (_name, cursor) => {
		const { items } = await listComments({ ...thread, cursor });
		expect(items).toHaveLength(3);
	});
});
