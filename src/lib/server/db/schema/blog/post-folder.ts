/**
 * BLOG POST-FOLDER — Hierarchical folder structure for blog posts.
 *
 * Mirrors `desk.folder`: adjacency list with self-FK cascade, per-user ownership,
 * unique `(userId, parentId, name)` nullsNotDistinct so both root and nested
 * collisions surface as `folder_name_conflict` instead of raw PG errors.
 *
 * Separate table (not unified with desk) so `blog.post.folder_id` can FK-narrow
 * to only blog-post folders at the DB layer — cross-domain placement is
 * impossible, no discriminator column needed.
 */
import { foreignKey, index, text, timestamp, unique } from 'drizzle-orm/pg-core';
import { user } from '../auth/_better-auth';
import { blogSchema } from './schema';

export const postFolder = blogSchema.table(
	'post_folder',
	{
		id: text('id').primaryKey(),
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		/** Parent folder of the same owner: composite FK `(parent_id, user_id)`, cascading. */
		parentId: text('parent_id'),
		name: text('name').notNull().default('New Folder'),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
		updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
	},
	(table) => [
		unique('blog_post_folder_user_parent_name_key').on(table.userId, table.parentId, table.name).nullsNotDistinct(),
		index('blog_post_folder_user_idx').on(table.userId),
		// Target of every composite owner FK into this table (children, parents, placed rows).
		unique('blog_post_folder_id_owner_key').on(table.id, table.userId),
		foreignKey({
			name: 'blog_post_folder_parent_owner_fk',
			columns: [table.parentId, table.userId],
			foreignColumns: [table.id, table.userId],
		}).onDelete('cascade'),
	],
);
