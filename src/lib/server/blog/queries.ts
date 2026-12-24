import { type AnyColumn, and, asc, count, desc, eq, exists, inArray, isNull, sql } from 'drizzle-orm';
import { baseLocale } from '#lib/i18n/index.ts';
import { db } from '#lib/server/db/index.ts';
import { localeRegconfig } from '#lib/server/db/regconfig.ts';
import { user } from '#lib/server/db/schema/auth/index.ts';
import {
	asset,
	domain,
	post,
	postAsset,
	postTag,
	publishedRevision,
	revision,
	tag,
} from '#lib/server/db/schema/blog/index.ts';
import type {
	BlogAsset,
	BlogDomain,
	BlogTag,
	DomainWithCount,
	ListPostsOptions,
	PostListItem,
	PublishedPost,
	TagWithCount,
} from './types';

const DEFAULT_PAGE_SIZE = 20;

/** The slug, or the title or summary the list shows, contains the text; `strpos` takes `%` and `_` literally. */
function matchesLatestRevision(text: string) {
	const latest = latestHeadline();
	const contains = (column: AnyColumn) => sql`strpos(lower(${column}), lower(${text})) > 0`;
	const byHeadline = db
		.select({ postId: latest.postId })
		.from(latest)
		.where(sql`${contains(latest.title)} OR ${contains(latest.summary)}`);
	return sql`(${contains(post.slug)} OR ${exists(byHeadline)})`;
}

const headlineColumns = {
	postId: revision.postId,
	title: revision.title,
	summary: revision.summary,
	locale: revision.locale,
};

/** `.desc()` indexes are stored NULLS LAST; a plain `ORDER BY … DESC` means NULLS FIRST and cannot use their order. */
const newestFirst = (column: AnyColumn) => sql`${desc(column)} nulls last`;

/** The newest revision of the `post` row it is correlated with: one index entry, however many edits and locales exist. */
function latestHeadline() {
	return db
		.select(headlineColumns)
		.from(revision)
		.where(eq(revision.postId, post.id))
		.orderBy(newestFirst(revision.createdAt))
		.limit(1)
		.as('latest');
}

function latestHeadlines(postIds: string[]) {
	const latest = latestHeadline();
	return db
		.select({ postId: latest.postId, title: latest.title, summary: latest.summary, locale: latest.locale })
		.from(post)
		.innerJoinLateral(latest, sql`true`)
		.where(inArray(post.id, postIds));
}

/** One published revision per post: the reader's locale, else English, else the first other one. */
function publishedHeadlines(postIds: string[], locale: string) {
	return db
		.selectDistinctOn([publishedRevision.postId], headlineColumns)
		.from(publishedRevision)
		.innerJoin(revision, eq(revision.id, publishedRevision.revisionId))
		.where(inArray(publishedRevision.postId, postIds))
		.orderBy(
			publishedRevision.postId,
			desc(eq(publishedRevision.locale, locale)),
			desc(eq(publishedRevision.locale, baseLocale)),
			publishedRevision.locale,
		);
}

export async function listPosts(options: ListPostsOptions = {}): Promise<{
	items: PostListItem[];
	total: number;
}> {
	const {
		status,
		authorId,
		domainSlug,
		tagSlug,
		search,
		locale,
		page = 1,
		pageSize = DEFAULT_PAGE_SIZE,
		sort = 'created',
		dir = 'desc',
	} = options;

	const conditions = [isNull(post.deletedAt)];
	if (status) conditions.push(eq(post.status, status));
	if (authorId) conditions.push(eq(post.authorId, authorId));

	if (domainSlug) {
		conditions.push(
			inArray(post.domainId, db.select({ id: domain.id }).from(domain).where(eq(domain.slug, domainSlug))),
		);
	}
	if (tagSlug) {
		conditions.push(
			inArray(
				post.id,
				db
					.select({ postId: postTag.postId })
					.from(postTag)
					.innerJoin(tag, eq(tag.id, postTag.tagId))
					.where(eq(tag.slug, tagSlug)),
			),
		);
	}
	if (search) conditions.push(matchesLatestRevision(search));

	const where = and(...conditions);

	const sortColumn = {
		created: post.createdAt,
		updated: post.updatedAt,
		published: post.publishedAt,
		title: post.slug, // sort by slug as proxy; title is on revision
		status: post.status,
	}[sort];
	const direction = dir === 'asc' ? asc : desc;
	// Offered the index order, the planner walks the whole index for a rare tag or domain.
	const narrowed = Boolean(tagSlug || domainSlug);
	const followsPublishedIndex = status === 'published' && sort === 'published' && dir === 'desc' && !narrowed;
	const primaryOrder = followsPublishedIndex ? newestFirst(post.publishedAt) : direction(sortColumn);
	const offset = (page - 1) * pageSize;

	// Count and first-page fetch are independent — one round-trip wave, not two.
	const [countRows, posts] = await Promise.all([
		db.select({ total: count() }).from(post).where(where),
		db
			.select({
				id: post.id,
				slug: post.slug,
				status: post.status,
				authorId: post.authorId,
				authorName: user.name,
				domainId: post.domainId,
				folderId: post.folderId,
				publishedAt: post.publishedAt,
				createdAt: post.createdAt,
				updatedAt: post.updatedAt,
				sourcePath: post.sourcePath,
			})
			.from(post)
			.leftJoin(user, eq(post.authorId, user.id))
			.where(where)
			.orderBy(primaryOrder, direction(post.id))
			.limit(pageSize)
			.offset(offset),
	]);
	const total = countRows[0]?.total ?? 0;

	if (posts.length === 0) return { items: [], total };

	// Revisions, tags, and domains all depend only on the fetched post IDs, not on
	// each other — resolve them in one parallel wave instead of three serial ones.
	const postIds = posts.map((p) => p.id);
	const domainIds = [...new Set(posts.map((p) => p.domainId).filter(Boolean))] as string[];

	const [headlines, postTagRows, domainRows] = await Promise.all([
		locale ? publishedHeadlines(postIds, locale) : latestHeadlines(postIds),
		db
			.select({
				postId: postTag.postId,
				tagId: tag.id,
				tagSlug: tag.slug,
				tagName: tag.name,
				tagNameI18n: tag.nameI18n,
				tagIcon: tag.icon,
				tagColor: tag.color,
				tagGlyph: tag.glyph,
			})
			.from(postTag)
			.innerJoin(tag, eq(postTag.tagId, tag.id))
			.where(inArray(postTag.postId, postIds)),
		domainIds.length > 0
			? db
					.select({ id: domain.id, slug: domain.slug, name: domain.name, icon: domain.icon, color: domain.color })
					.from(domain)
					.where(inArray(domain.id, domainIds))
			: Promise.resolve(
					[] as Array<{ id: string; slug: string; name: string; icon: string | null; color: number | null }>,
				),
	]);

	const headlineByPost = new Map(headlines.map((headline) => [headline.postId, headline]));

	const tagMap = new Map<string, PostListItem['tags']>();
	for (const row of postTagRows) {
		const tags = tagMap.get(row.postId) ?? [];
		tags.push({
			id: row.tagId,
			slug: row.tagSlug,
			name: row.tagName,
			nameI18n: row.tagNameI18n,
			icon: row.tagIcon,
			color: row.tagColor,
			glyph: row.tagGlyph,
		});
		tagMap.set(row.postId, tags);
	}

	const domainMap = new Map<
		string,
		{ id: string; slug: string; name: string; icon: string | null; color: number | null }
	>();
	for (const d of domainRows) {
		domainMap.set(d.id, d);
	}

	const items: PostListItem[] = posts.map((p) => {
		const headline = headlineByPost.get(p.id);
		return {
			...p,
			title: headline?.title ?? '(untitled)',
			summary: headline?.summary ?? null,
			locale: headline?.locale ?? null,
			domain: p.domainId ? (domainMap.get(p.domainId) ?? null) : null,
			tags: tagMap.get(p.id) ?? [],
		};
	});

	return { items, total };
}

/**
 * Get a post by slug with its published revision for a locale.
 *
 * Two round trips, in order: the post with its revision, author and domain joined in,
 * then its tags. The domain is at most one row, so a left join costs nothing. Tags stay
 * separate because joining a many-side would multiply the revision HTML across rows.
 */
export async function getPublishedPostForSlug(slug: string, locale = 'en'): Promise<PublishedPost | null> {
	const [row] = await db
		.select({
			postId: post.id,
			slug: post.slug,
			publishedAt: post.publishedAt,
			authorId: user.id,
			authorName: user.name,
			authorImage: user.image,
			revisionTitle: revision.title,
			revisionSummary: revision.summary,
			revisionHtml: revision.renderedHtml,
			revisionEmbeds: revision.embedDescriptors,
			revisionLocale: revision.locale,
			revisionCreatedAt: revision.createdAt,
			domainId: domain.id,
			domainSlug: domain.slug,
			domainName: domain.name,
			domainIcon: domain.icon,
			domainColor: domain.color,
		})
		.from(post)
		.innerJoin(publishedRevision, eq(post.id, publishedRevision.postId))
		.innerJoin(revision, eq(publishedRevision.revisionId, revision.id))
		.leftJoin(user, eq(post.authorId, user.id))
		.leftJoin(domain, eq(post.domainId, domain.id))
		.where(
			and(
				eq(post.slug, slug),
				eq(publishedRevision.locale, locale),
				eq(post.status, 'published'),
				isNull(post.deletedAt),
			),
		)
		.limit(1);

	if (!row) return null;

	const postDomain =
		row.domainId !== null && row.domainSlug !== null && row.domainName !== null
			? {
					id: row.domainId,
					slug: row.domainSlug,
					name: row.domainName,
					icon: row.domainIcon,
					color: row.domainColor,
				}
			: null;

	const tags = await db
		.select({
			id: tag.id,
			slug: tag.slug,
			name: tag.name,
			nameI18n: tag.nameI18n,
			icon: tag.icon,
			color: tag.color,
			glyph: tag.glyph,
		})
		.from(tag)
		.innerJoin(postTag, eq(tag.id, postTag.tagId))
		.where(eq(postTag.postId, row.postId));

	return {
		id: row.postId,
		slug: row.slug,
		publishedAt: row.publishedAt ?? new Date(),
		author: {
			id: row.authorId ?? '',
			name: row.authorName ?? 'Unknown',
			image: row.authorImage,
		},
		revision: {
			title: row.revisionTitle,
			summary: row.revisionSummary,
			renderedHtml: row.revisionHtml ?? '',
			embedDescriptors: row.revisionEmbeds,
			locale: row.revisionLocale,
			createdAt: row.revisionCreatedAt,
		},
		domain: postDomain,
		tags,
	};
}

export async function getPostById(id: string) {
	const [row] = await db
		.select()
		.from(post)
		.where(and(eq(post.id, id), isNull(post.deletedAt)))
		.limit(1);
	return row ?? null;
}

export async function getPostBySlug(slug: string) {
	const [row] = await db
		.select()
		.from(post)
		.where(and(eq(post.slug, slug), isNull(post.deletedAt)))
		.limit(1);
	return row ?? null;
}

export async function getLatestRevision(postId: string, locale = 'en') {
	const [row] = await db
		.select()
		.from(revision)
		.where(and(eq(revision.postId, postId), eq(revision.locale, locale)))
		.orderBy(newestFirst(revision.createdAt))
		.limit(1);
	return row ?? null;
}

export async function listTags(offset = 0, limit = 50): Promise<{ items: TagWithCount[]; total: number }> {
	const [items, [countResult]] = await Promise.all([
		db
			.select({
				id: tag.id,
				slug: tag.slug,
				name: tag.name,
				nameI18n: tag.nameI18n,
				icon: tag.icon,
				color: tag.color,
				glyph: tag.glyph,
				postCount: count(postTag.postId),
			})
			.from(tag)
			.leftJoin(postTag, eq(tag.id, postTag.tagId))
			.groupBy(tag.id, tag.slug, tag.name, tag.nameI18n, tag.icon, tag.color, tag.glyph)
			.orderBy(asc(tag.name))
			.offset(offset)
			.limit(limit),
		db.select({ total: count() }).from(tag),
	]);

	return { items, total: countResult?.total ?? 0 };
}

export async function listDomains(offset = 0, limit = 50): Promise<{ items: DomainWithCount[]; total: number }> {
	const [items, [countResult]] = await Promise.all([
		db
			.select({
				id: domain.id,
				slug: domain.slug,
				name: domain.name,
				icon: domain.icon,
				color: domain.color,
				description: domain.description,
				nameI18n: domain.nameI18n,
				descriptionI18n: domain.descriptionI18n,
				postCount: count(post.id),
			})
			.from(domain)
			.leftJoin(post, and(eq(post.domainId, domain.id), isNull(post.deletedAt)))
			.groupBy(domain.id)
			.orderBy(asc(domain.name))
			.offset(offset)
			.limit(limit),
		db.select({ total: count() }).from(domain),
	]);

	return { items, total: countResult?.total ?? 0 };
}

export async function getDomainBySlug(slug: string): Promise<BlogDomain | null> {
	const [row] = await db.select().from(domain).where(eq(domain.slug, slug)).limit(1);
	return row ?? null;
}

/** Headline highlight sentinels — non-printing bytes so they never collide with
 * real content. The search layer strips them into plain text + offset ranges. */
export const HL_START = ''; // STX
export const HL_STOP = ''; // ETX

export interface RevisionSearchHit {
	postId: string;
	slug: string;
	locale: string;
	title: string;
	summary: string | null;
	/** `ts_headline` excerpt with HL sentinels around matches. */
	headline: string;
	rank: number;
}

/**
 * Full-text search over PUBLISHED, non-deleted revisions for a given locale.
 *
 * Joins `published_revision` → `revision` → `post` so only currently-published,
 * non-soft-deleted content matches (drafts never surface). Uses the locale's
 * `regconfig` symmetrically at index and query time.
 */
export async function searchPublishedRevisions(
	query: string,
	locale: string,
	limit = 20,
): Promise<RevisionSearchHit[]> {
	const cfg = localeRegconfig(locale);
	const tsquery = sql`websearch_to_tsquery(${cfg}::regconfig, ${query})`;
	const headlineOpts = `StartSel=${HL_START},StopSel=${HL_STOP},MaxFragments=1,MinWords=6,MaxWords=26,ShortWord=2`;
	const rank = sql<number>`ts_rank_cd(${revision.searchVector}, ${tsquery})`.as('rank');

	return db
		.select({
			postId: revision.postId,
			slug: post.slug,
			locale: revision.locale,
			title: revision.title,
			summary: revision.summary,
			headline: sql<string>`ts_headline(${cfg}::regconfig, ${revision.markdown}, ${tsquery}, ${headlineOpts})`,
			rank,
		})
		.from(publishedRevision)
		.innerJoin(revision, eq(revision.id, publishedRevision.revisionId))
		.innerJoin(post, eq(post.id, publishedRevision.postId))
		.where(
			and(
				eq(publishedRevision.locale, locale),
				eq(post.status, 'published'),
				isNull(post.deletedAt),
				sql`${revision.searchVector} @@ ${tsquery}`,
			),
		)
		.orderBy(desc(rank))
		.limit(limit);
}

export async function getTagBySlug(slug: string): Promise<BlogTag | null> {
	const [row] = await db.select().from(tag).where(eq(tag.slug, slug)).limit(1);
	return row ?? null;
}

/** Published posts for RSS feed (lightweight, no pagination). */
export async function listPublishedPostsForFeed(limit = 20): Promise<
	{
		slug: string;
		title: string;
		summary: string | null;
		locale: string | null;
		publishedAt: Date;
		authorName: string | null;
	}[]
> {
	const posts = await db
		.select({
			id: post.id,
			slug: post.slug,
			publishedAt: post.publishedAt,
			authorName: user.name,
		})
		.from(post)
		.leftJoin(user, eq(post.authorId, user.id))
		.where(and(eq(post.status, 'published'), isNull(post.deletedAt)))
		.orderBy(newestFirst(post.publishedAt), desc(post.id))
		.limit(limit);

	if (posts.length === 0) return [];

	const headlines = await publishedHeadlines(
		posts.map((p) => p.id),
		baseLocale,
	);
	const headlineByPost = new Map(headlines.map((headline) => [headline.postId, headline]));

	return posts.map((p) => {
		const headline = headlineByPost.get(p.id);
		return {
			slug: p.slug,
			title: headline?.title ?? '(untitled)',
			summary: headline?.summary ?? null,
			locale: headline?.locale ?? null,
			publishedAt: p.publishedAt ?? new Date(),
			authorName: p.authorName,
		};
	});
}

/** Each published post's address: the locales it is published in, the only ones that answer. */
export async function listPublishedPostAddresses(
	limit: number,
): Promise<{ slug: string; locales: string[]; lastModified: Date }[]> {
	return db
		.select({
			slug: post.slug,
			locales: sql<string[]>`array_agg(${publishedRevision.locale} ORDER BY ${publishedRevision.locale})`,
			lastModified: sql`greatest(${post.publishedAt}, max(${revision.createdAt}))`.mapWith(revision.createdAt),
		})
		.from(post)
		.innerJoin(publishedRevision, eq(publishedRevision.postId, post.id))
		.innerJoin(revision, eq(revision.id, publishedRevision.revisionId))
		.where(and(eq(post.status, 'published'), isNull(post.deletedAt)))
		.groupBy(post.id)
		.orderBy(desc(post.publishedAt))
		.limit(limit);
}

export async function getTagsForPost(postId: string) {
	return db
		.select({ id: tag.id, slug: tag.slug, name: tag.name, icon: tag.icon, color: tag.color, glyph: tag.glyph })
		.from(tag)
		.innerJoin(postTag, eq(tag.id, postTag.tagId))
		.where(eq(postTag.postId, postId));
}

export async function isSlugTaken(slug: string, excludePostId?: string): Promise<boolean> {
	const conditions = [eq(post.slug, slug), isNull(post.deletedAt)];
	if (excludePostId) conditions.push(sql`${post.id} != ${excludePostId}`);

	const [row] = await db
		.select({ id: post.id })
		.from(post)
		.where(and(...conditions))
		.limit(1);
	return !!row;
}

export async function listAssets(
	uploaderId?: string,
	offset = 0,
	limit = 50,
): Promise<{ items: BlogAsset[]; total: number }> {
	const where = uploaderId ? eq(asset.uploaderId, uploaderId) : undefined;

	const [items, [countResult]] = await Promise.all([
		db.select().from(asset).where(where).orderBy(desc(asset.createdAt)).offset(offset).limit(limit),
		db.select({ total: count() }).from(asset).where(where),
	]);

	return { items, total: countResult?.total ?? 0 };
}

/**
 * Get a single asset by ID — NO access filtering.
 *
 * Authoring use only: every caller must already have proven authority, e.g. via
 * `guardAssetOwnership`. For anything reachable without a session use
 * `getPublicAssetById`.
 */
export async function getAssetById(id: string): Promise<BlogAsset | null> {
	const [row] = await db.select().from(asset).where(eq(asset.id, id)).limit(1);
	return row ?? null;
}

/**
 * Get an asset only if it is attached to a published, non-deleted post.
 *
 * `blog.asset` has no `published` flag of its own, so reachability has to be
 * derived through the `post_asset` link. Without this, the public image proxy
 * would presign ANY asset by id — including images belonging to unpublished drafts
 * and to other authors — to anonymous callers.
 */
export async function getPublicAssetById(id: string): Promise<BlogAsset | null> {
	const [row] = await db
		.select({ asset })
		.from(asset)
		.innerJoin(postAsset, eq(postAsset.assetId, asset.id))
		.innerJoin(post, eq(post.id, postAsset.postId))
		.where(and(eq(asset.id, id), eq(post.status, 'published'), isNull(post.deletedAt)))
		.limit(1);
	return row?.asset ?? null;
}

/**
 * Every storage key the database still references.
 *
 * Deliberately unfiltered — draft, published, folder-less, orphaned-from-posts:
 * if a row names the key, the object is not garbage. The reaper that consumes
 * this deletes what is NOT in the result, so anything this misses is deleted,
 * which makes "return too much" the only safe direction to be wrong in.
 */
export async function listAllAssetStorageKeys(): Promise<string[]> {
	const rows = await db.select({ storageKey: asset.storageKey }).from(asset);
	return rows.map((row) => row.storageKey);
}

/**
 * Same reachability rule as `getPublicAssetById`, keyed on the R2 storage key.
 *
 * Backs the legacy media proxy. Without this lookup the proxy would presign any
 * `blog/`-prefixed key, unable to tell a real asset from a guessed one.
 */
export async function getPublicAssetByStorageKey(storageKey: string): Promise<BlogAsset | null> {
	const [row] = await db
		.select({ asset })
		.from(asset)
		.innerJoin(postAsset, eq(postAsset.assetId, asset.id))
		.innerJoin(post, eq(post.id, postAsset.postId))
		.where(and(eq(asset.storageKey, storageKey), eq(post.status, 'published'), isNull(post.deletedAt)))
		.limit(1);
	return row?.asset ?? null;
}
