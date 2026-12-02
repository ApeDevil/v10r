/**
 * PUBLISHED REVISION — Locale-aware publish pointers.
 * One published revision per (post, locale) pair.
 * Publishing a new revision for a locale is an UPSERT.
 * The pointer can only name a revision of the same post and locale: composite FK
 * `(revision_id, post_id, locale)` (P-5).
 */
import { foreignKey, index, primaryKey, text } from 'drizzle-orm/pg-core';
import { post } from './post';
import { revision } from './revision';
import { blogSchema } from './schema';

export const publishedRevision = blogSchema.table(
	'published_revision',
	{
		postId: text('post_id')
			.notNull()
			.references(() => post.id, { onDelete: 'cascade' }),
		locale: text('locale').notNull(),
		revisionId: text('revision_id').notNull(),
	},
	(table) => [
		primaryKey({ columns: [table.postId, table.locale] }),
		index('blog_published_revision_idx').on(table.revisionId),
		foreignKey({
			name: 'blog_published_revision_revision_fk',
			columns: [table.revisionId, table.postId, table.locale],
			foreignColumns: [revision.id, revision.postId, revision.locale],
		}).onDelete('restrict'),
	],
);
