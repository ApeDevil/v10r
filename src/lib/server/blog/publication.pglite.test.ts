import type { PGlite } from '@electric-sql/pglite';
import { eq, type Logger } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { user } from '#lib/server/db/schema/auth/_better-auth.ts';
import { asset, comment, domain, post, postTag, publishedRevision, tag } from '#lib/server/db/schema/blog/index.ts';
import { makeUser } from '#lib/server/test/fixtures.ts';

let testClient: PGlite;
const sent: string[] = [];

vi.mock('#lib/server/db/index.ts', async () => {
	const { createTestDb } = await import('#lib/server/test/db.ts');
	const logger: Logger = { logQuery: (query) => sent.push(query) };
	const { db, client } = await createTestDb({ logger });
	testClient = client;
	return { db };
});

const rendering = vi.hoisted(() => ({ fails: false }));
vi.mock('./pipeline', async (original) => {
	const real = await original<typeof import('./pipeline')>();
	return {
		...real,
		renderBlogPost: (...args: Parameters<typeof real.renderBlogPost>) =>
			rendering.fails
				? Promise.resolve({ html: '<p class="render-error"></p>', embeds: [], toc: [], failed: true })
				: real.renderBlogPost(...args),
	};
});

const { db } = await import('#lib/server/db/index.ts');
const {
	createPost,
	createRevision,
	getPublicAssetById,
	getPublishedPostForSlug,
	listPosts,
	listPublishedPostAddresses,
	publishRevision,
	softDeletePost,
	unpublishPost,
} = await import('./index');

const AUTHOR = 'usr_author';
const STRANGER = 'usr_stranger';
let serial = 0;

async function draft(locales: string[] = ['en'], markdown = 'Text.') {
	serial++;
	const row = await createPost(AUTHOR, { slug: `post-${serial}` });
	await db.update(post).set({ domainId: 'dom_1' }).where(eq(post.id, row.id));
	const revisions: Record<string, string> = {};
	for (const locale of locales) {
		const written = await createRevision(row.id, {
			title: `${locale} title ${serial}`,
			markdown,
			locale,
			authorId: AUTHOR,
		});
		revisions[locale] = written.id;
	}
	return { id: row.id, slug: row.slug, revisions };
}

const statusOf = async (id: string) => (await db.select().from(post).where(eq(post.id, id)))[0].status;

beforeAll(async () => {
	await db.insert(user).values([makeUser({ id: AUTHOR }), makeUser({ id: STRANGER, email: 'stranger@test.local' })]);
	await db.insert(domain).values({ id: 'dom_1', slug: 'notes', name: 'Notes' });
	await db.insert(asset).values(
		[
			['ast_own', AUTHOR, 'blog/11111111-1111-4111-8111-111111111111.png'],
			['ast_other', STRANGER, 'blog/22222222-2222-4222-8222-222222222222.png'],
			['ast_scene', AUTHOR, 'blog/33333333-3333-4333-8333-333333333333.glb'],
		].map(([id, uploaderId, storageKey]) => ({
			id,
			uploaderId,
			storageKey,
			fileName: id,
			mimeType: 'image/png',
			fileSize: 1,
		})),
	);
});

afterAll(async () => {
	await testClient?.close();
});

describe('publishing a revision', () => {
	it('serves the published revision in its own locale and keeps a later draft out of sight', async () => {
		const { id, slug, revisions } = await draft(['en', 'de']);
		await publishRevision(id, 'en', revisions.en);
		await createRevision(id, { title: 'Secret draft', markdown: 'Later.', locale: 'en', authorId: AUTHOR });
		expect((await getPublishedPostForSlug(slug, 'en'))?.revision.title).toBe(`en title ${serial}`);
		expect(await getPublishedPostForSlug(slug, 'de')).toBeNull();
	});

	it("refuses another post's revision", async () => {
		const [mine, other] = [await draft(), await draft()];
		await expect(publishRevision(mine.id, 'en', other.revisions.en)).rejects.toThrow('does not belong');
		expect(await statusOf(mine.id)).toBe('draft');
	});

	it('keeps the text of a revision that could not be rendered, and refuses to publish it', async () => {
		rendering.fails = true;
		const failed = await draft().finally(() => {
			rendering.fails = false;
		});
		await expect(publishRevision(failed.id, 'en', failed.revisions.en)).rejects.toThrow('could not be rendered');
		expect(await statusOf(failed.id)).toBe('draft');
	});
});

describe('the images of a published post', () => {
	it("become public with it, but another author's never do", async () => {
		const { id, revisions } = await draft(
			['en'],
			[
				'![Mine](/api/blog/assets/ast_own/image)',
				'![Theirs](/api/blog/assets/ast_other/image)',
				'::scene{src="blog/33333333-3333-4333-8333-333333333333.glb"}',
			].join('\n\n'),
		);
		expect(await getPublicAssetById('ast_own')).toBeNull();
		await publishRevision(id, 'en', revisions.en);
		expect((await getPublicAssetById('ast_own'))?.id).toBe('ast_own');
		expect((await getPublicAssetById('ast_scene'))?.id).toBe('ast_scene');
		expect(await getPublicAssetById('ast_other')).toBeNull();
		await unpublishPost(id);
		expect(await getPublicAssetById('ast_own')).toBeNull();
	});
});

describe('unpublishing a post', () => {
	it('takes a commented post offline and keeps its thread', async () => {
		const { id, slug, revisions } = await draft(['en', 'de']);
		await publishRevision(id, 'en', revisions.en);
		await publishRevision(id, 'de', revisions.de);
		await db
			.insert(comment)
			.values({ id: 'cmt_kept', postId: id, locale: 'en', authorId: STRANGER, body: 'Hi', clientNonce: 'nonce' });
		await unpublishPost(id);
		expect(await statusOf(id)).toBe('archived');
		expect(await getPublishedPostForSlug(slug, 'en')).toBeNull();
		const pointers = await db.select().from(publishedRevision).where(eq(publishedRevision.postId, id));
		expect(pointers.map((row) => row.locale)).toEqual(['en']);
		expect(await db.select().from(comment).where(eq(comment.id, 'cmt_kept'))).toHaveLength(1);
	});
});

describe('the addresses of published posts', () => {
	it('name only the locales a post is published in, and no draft or deleted post', async () => {
		const both = await draft(['en', 'de']);
		await publishRevision(both.id, 'en', both.revisions.en);
		await publishRevision(both.id, 'de', both.revisions.de);
		const germanOnly = await draft(['en', 'de']);
		await publishRevision(germanOnly.id, 'de', germanOnly.revisions.de);
		const gone = await draft();
		await publishRevision(gone.id, 'en', gone.revisions.en);
		await softDeletePost(gone.id);
		const unwritten = await draft();

		const addresses = new Map((await listPublishedPostAddresses(500)).map((entry) => [entry.slug, entry]));
		expect(addresses.get(both.slug)?.locales).toEqual(['de', 'en']);
		expect(addresses.get(germanOnly.slug)?.locales).toEqual(['de']);
		expect(addresses.get(both.slug)?.lastModified).toBeInstanceOf(Date);
		expect(addresses.has(gone.slug)).toBe(false);
		expect(addresses.has(unwritten.slug)).toBe(false);
	});
});

describe('filtering listPosts', () => {
	it('filters by tag and domain inside the page read, without a read of its own', async () => {
		const tagged = await draft();
		await db.insert(tag).values({ id: 'tag_1', slug: 'rare', name: 'Rare' });
		await db.insert(postTag).values({ postId: tagged.id, tagId: 'tag_1' });
		const from = sent.length;
		const page = await listPosts({ tagSlug: 'rare', domainSlug: 'notes' });
		expect(page).toMatchObject({ total: 1, items: [{ id: tagged.id }] });
		expect(sent.length - from).toBe(5);
		expect(await listPosts({ tagSlug: 'absent' })).toEqual({ items: [], total: 0 });
		expect(await listPosts({ domainSlug: 'absent' })).toEqual({ items: [], total: 0 });
	});

	it('searches every post, not the page it is showing, and takes % and _ literally', async () => {
		const target = await draft();
		await createRevision(target.id, { title: 'Needle 50%_x', markdown: 'x', authorId: AUTHOR });
		await draft();
		await draft();
		const found = await listPosts({ search: 'needle', pageSize: 1, sort: 'created', dir: 'desc' });
		expect(found).toMatchObject({ total: 1, items: [{ id: target.id }] });
		expect((await listPosts({ search: '50%_' })).total).toBe(1);
		expect((await listPosts({ search: '5%0' })).total).toBe(0);
	});
});
