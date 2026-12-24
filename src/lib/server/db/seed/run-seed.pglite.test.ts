import type { PGlite } from '@electric-sql/pglite';
import { count, eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestDb } from '#lib/server/test/db.ts';
import { makeUser } from '#lib/server/test/fixtures.ts';
import { announcements } from '../schema/admin/announcements';
import { user } from '../schema/auth/_better-auth';
import { domain, post } from '../schema/blog/post';
import { publishedRevision } from '../schema/blog/published-revision';
import { revision } from '../schema/blog/revision';
import { tag } from '../schema/blog/tag';
import { runSeed, type SeedDb } from './index';

let db: Awaited<ReturnType<typeof createTestDb>>['db'];
let client: PGlite;
const seed = () => runSeed(db as unknown as SeedDb);

async function rowCounts() {
	const counts: Record<string, number> = {};
	for (const [name, table] of Object.entries({ domain, tag, post, revision, publishedRevision, announcements }))
		counts[name] = (await db.select({ n: count() }).from(table))[0].n;
	return counts;
}

beforeEach(async () => {
	({ db, client } = await createTestDb());
	vi.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(async () => {
	vi.restoreAllMocks();
	await client.close();
});

describe('runSeed', () => {
	it('fills an empty database, and gains the demo post once an author exists', async () => {
		await seed();
		expect(await rowCounts()).toMatchObject({ domain: 2, tag: 4, post: 0, announcements: 1 });
		await db.insert(user).values(makeUser({ id: 'author' }));
		await seed();
		expect(await rowCounts()).toMatchObject({ post: 1, revision: 3, publishedRevision: 3, announcements: 1 });
	});

	it('run again, leaves what an administrator changed since alone', async () => {
		await db.insert(user).values(makeUser({ id: 'author' }));
		await seed();
		const before = await rowCounts();
		await db.update(announcements).set({ active: false, body: 'edited' });
		await db.update(post).set({ status: 'archived', publishedAt: new Date('2026-01-01T00:00:00Z') });
		await seed();
		expect(await rowCounts()).toEqual(before);
		expect((await db.select().from(announcements))[0]).toMatchObject({ active: false, body: 'edited' });
		expect((await db.select().from(post))[0]).toMatchObject({
			status: 'archived',
			publishedAt: new Date('2026-01-01T00:00:00Z'),
		});
	});

	it('run after the demo post went to the trash, neither fails nor brings it back', async () => {
		await db.insert(user).values(makeUser({ id: 'author' }));
		await seed();
		await db.update(post).set({ deletedAt: new Date() });
		await seed();
		expect((await db.select().from(post)).map((row) => row.deletedAt === null)).toEqual([false]);
	});

	it('leaves a post someone else wrote under the demo slug untouched', async () => {
		await db.insert(user).values(makeUser({ id: 'author' }));
		await db.insert(post).values({ id: 'pst_own', slug: 'i18n-stance-c-demo', authorId: 'author', status: 'draft' });
		await seed();
		expect(await db.select().from(post)).toMatchObject([{ id: 'pst_own', status: 'draft' }]);
		expect(await db.select().from(revision).where(eq(revision.postId, 'pst_own'))).toEqual([]);
	});
});
