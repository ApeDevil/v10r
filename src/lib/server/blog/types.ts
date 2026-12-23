import type { InferSelectModel } from 'drizzle-orm';
import type { TranslationMap } from '#lib/i18n/translate.ts';
import type { asset, domain, post, revision, tag } from '#lib/server/db/schema/blog/index.ts';
import type { PostStatus } from '#lib/types/db-enums.ts';

export type BlogPost = InferSelectModel<typeof post>;
export type BlogRevision = InferSelectModel<typeof revision>;
export type BlogTag = InferSelectModel<typeof tag>;
export type BlogAsset = InferSelectModel<typeof asset>;
export type BlogDomain = InferSelectModel<typeof domain>;

export interface PostListItem {
	id: string;
	slug: string;
	status: PostStatus;
	/** NULL when the author was erased (`authorAttribution`). */
	authorId: string | null;
	authorName: string | null;
	folderId: string | null;
	publishedAt: Date | null;
	createdAt: Date;
	updatedAt: Date;
	/** When non-null, the post is owned by a markdown file at this path. Admin UI hides content edits. */
	sourcePath: string | null;
	/** From the published revision for the requested locale, or from the latest revision when none was requested */
	title: string;
	summary: string | null;
	/** The language the title and summary are written in; null for a post without a revision */
	locale: string | null;
	/** Subject area (one per post, null for drafts) */
	domain: { id: string; slug: string; name: string; icon: string | null; color: number | null } | null;
	/** Content format categories (zero-to-many) */
	tags: {
		id: string;
		slug: string;
		name: string;
		nameI18n: TranslationMap;
		icon: string | null;
		color: number | null;
		glyph: string | null;
	}[];
}

export interface PublishedPost {
	id: string;
	slug: string;
	publishedAt: Date;
	author: { id: string; name: string; image: string | null };
	revision: {
		title: string;
		summary: string | null;
		renderedHtml: string;
		embedDescriptors: unknown;
		locale: string;
		createdAt: Date;
	};
	domain: { id: string; slug: string; name: string; icon: string | null; color: number | null } | null;
	tags: BlogTag[];
}

export interface TagWithCount extends BlogTag {
	postCount: number;
}

export interface DomainWithCount extends BlogDomain {
	postCount: number;
}

export interface EmbedDescriptor {
	id: string;
	kind: string;
	attrs: Record<string, string>;
	content?: string;
}

export interface TocEntry {
	depth: number;
	id: string;
	text: string;
}

export interface ListPostsOptions {
	status?: PostStatus;
	authorId?: string;
	domainSlug?: string;
	tagSlug?: string;
	search?: string;
	/** The reader's locale: lists published revisions in it, falling back to English and then any other. */
	locale?: string;
	page?: number;
	pageSize?: number;
	sort?: 'created' | 'updated' | 'published' | 'title' | 'status';
	dir?: 'asc' | 'desc';
}
