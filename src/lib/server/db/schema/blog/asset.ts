/**
 * BLOG ASSET + POST_ASSET — File metadata (blobs in R2).
 * Assets survive user deletion (SET NULL on uploader; erasure moves them to root first,
 * because a folder is always the uploader's own: composite FK `(folder_id, uploader_id)`).
 * post_asset uses RESTRICT to prevent deleting in-use assets.
 */
import { sql } from 'drizzle-orm';
import { check, foreignKey, index, integer, primaryKey, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';
import { user } from '../auth/_better-auth';
import { assetFolder } from './asset-folder';
import { post } from './post';
import { blogSchema } from './schema';

export const asset = blogSchema.table(
	'asset',
	{
		id: text('id').primaryKey(),
		uploaderId: text('uploader_id').references(() => user.id, { onDelete: 'set null' }),
		fileName: text('file_name').notNull(),
		mimeType: text('mime_type').notNull(),
		fileSize: integer('file_size').notNull(),
		storageKey: text('storage_key').notNull(),
		altText: text('alt_text'),
		width: integer('width'),
		height: integer('height'),
		/**
		 * Parent folder (nullable = root under virtual:assets), always the uploader's own. NO ACTION:
		 * `deleteAssetFolder` moves the folder's assets to root before deleting it.
		 */
		folderId: text('folder_id'),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
	},
	(table) => [
		uniqueIndex('blog_asset_storage_key_idx').on(table.storageKey),
		index('blog_asset_uploader_idx').on(table.uploaderId),
		index('blog_asset_uploader_folder_idx').on(table.uploaderId, table.folderId),
		// Backs the folder FK's check when a folder is deleted.
		index('blog_asset_folder_idx').on(table.folderId),
		check('file_size_positive', sql`${table.fileSize} > 0`),
		foreignKey({
			name: 'blog_asset_folder_owner_fk',
			columns: [table.folderId, table.uploaderId],
			foreignColumns: [assetFolder.id, assetFolder.userId],
		}),
		check('blog_asset_folder_needs_uploader', sql`${table.folderId} IS NULL OR ${table.uploaderId} IS NOT NULL`),
	],
);

export const postAsset = blogSchema.table(
	'post_asset',
	{
		postId: text('post_id')
			.notNull()
			.references(() => post.id, { onDelete: 'cascade' }),
		assetId: text('asset_id')
			.notNull()
			.references(() => asset.id, { onDelete: 'restrict' }),
	},
	(table) => [
		primaryKey({ columns: [table.postId, table.assetId] }),
		index('blog_post_asset_asset_idx').on(table.assetId),
	],
);
