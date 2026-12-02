/**
 * BLOG POST — Aggregate root for blog content.
 * Owns revisions, tags, and asset associations.
 * Soft-deletable via deleted_at.
 *
 * BLOG DOMAIN — Subject area taxonomy (one per post).
 * Co-located here (above post) so post.domainId can reference it directly.
 * The `blog` schema object lives in ./schema so the folder FK can be wired
 * inline without the post ↔ folder import cycle re-forming.
 */
import { sql } from 'drizzle-orm';
import { check, foreignKey, index, integer, jsonb, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';
import type { TranslationMap } from '#lib/i18n/translate.ts';
import { user } from '../auth/_better-auth';
import { actorAttributionEnum } from '../auth/actor-attribution';
import { postFolder } from './post-folder';
import { blogSchema } from './schema';

export const domain = blogSchema.table(
	'domain',
	{
		id: text('id').primaryKey(),
		slug: text('slug').notNull(),
		name: text('name').notNull(),
		icon: text('icon'),
		color: integer('color'),
		description: text('description'),
		nameI18n: jsonb('name_i18n').$type<TranslationMap>().notNull().default(sql`'{}'::jsonb`),
		descriptionI18n: jsonb('description_i18n').$type<TranslationMap>().notNull().default(sql`'{}'::jsonb`),
	},
	(table) => [
		uniqueIndex('blog_domain_slug_idx').on(table.slug),
		check('domain_slug_format', sql`${table.slug} ~ '^[a-z0-9]([a-z0-9-]*[a-z0-9])?$'`),
		check('domain_color_range', sql`${table.color} IS NULL OR (${table.color} >= 1 AND ${table.color} <= 8)`),
	],
);

export const postStatusEnum = blogSchema.enum('post_status', ['draft', 'published', 'archived']);

export const post = blogSchema.table(
	'post',
	{
		id: text('id').primaryKey(),
		slug: text('slug').notNull(),
		/**
		 * The author: the byline AND the authorization owner (an author edits their own posts;
		 * admins edit any). A historical actor (`actor-attribution.ts`): erasure sets it NULL
		 * with `author_attribution = 'erased'`; the post keeps no false byline.
		 */
		authorId: text('author_id').references(() => user.id, { onDelete: 'restrict' }),
		authorAttribution: actorAttributionEnum('author_attribution').notNull().default('known'),
		domainId: text('domain_id').references(() => domain.id, { onDelete: 'set null' }),
		/**
		 * Parent folder (nullable = root level under virtual:blog). The folder must be the
		 * author's own: composite FK `(folder_id, author_id)`. NO ACTION: a folder still holding
		 * posts cannot be deleted, so `deletePostFolder` moves them to root first.
		 */
		folderId: text('folder_id'),
		status: postStatusEnum('status').notNull().default('draft'),
		publishedAt: timestamp('published_at', { withTimezone: true }),
		deletedAt: timestamp('deleted_at', { withTimezone: true }),
		/**
		 * File-as-source marker. When set, this post is owned by a markdown file at this path
		 * (e.g. `content/blog/my-slug`) and the admin UI hides content-edit affordances.
		 * NULL = admin-managed (existing posts and ad-hoc admin-created posts).
		 */
		sourcePath: text('source_path'),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
		updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
	},
	(table) => [
		uniqueIndex('blog_post_slug_idx').on(table.slug).where(sql`deleted_at IS NULL`),
		uniqueIndex('blog_post_source_path_idx').on(table.sourcePath).where(sql`source_path IS NOT NULL`),
		index('blog_post_author_idx').on(table.authorId),
		index('blog_post_status_published_idx').on(table.status, table.publishedAt.desc()),
		index('blog_post_active_idx').on(table.createdAt).where(sql`deleted_at IS NULL`),
		check('slug_format', sql`${table.slug} ~ '^[a-z0-9]([a-z0-9-]*[a-z0-9])?$'`),
		index('blog_post_domain_idx').on(table.domainId),
		index('blog_post_author_folder_idx').on(table.authorId, table.folderId),
		// Backs the folder FK's check when a folder is deleted.
		index('blog_post_folder_idx').on(table.folderId),
		foreignKey({
			name: 'blog_post_folder_owner_fk',
			columns: [table.folderId, table.authorId],
			foreignColumns: [postFolder.id, postFolder.userId],
		}),
		check(
			'blog_post_author_attribution',
			sql`(${table.authorId} IS NOT NULL) = (${table.authorAttribution} = 'known')`,
		),
		// An erased author's post has no folder: the composite FK would not be checked.
		check('blog_post_folder_needs_author', sql`${table.folderId} IS NULL OR ${table.authorId} IS NOT NULL`),
	],
);
