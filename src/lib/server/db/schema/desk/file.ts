/**
 * DESK FILE — Unified registry for all file types in the desk workspace.
 *
 * The Explorer queries this single table for listings. Type-specific data
 * (spreadsheet cells, future diagram content, etc.) lives in detail tables
 * joined by file_id.
 */
import { sql } from 'drizzle-orm';
import { boolean, foreignKey, index, text, timestamp } from 'drizzle-orm/pg-core';
import { user } from '../auth/_better-auth';
import { folder } from './folder';
import { deskSchema } from './schema';

export const fileTypeEnum = deskSchema.enum('file_type', ['spreadsheet', 'markdown', 'record']);

export const file = deskSchema.table(
	'file',
	{
		id: text('id').primaryKey(),
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		type: fileTypeEnum('type').notNull(),
		name: text('name').notNull().default('Untitled'),
		/**
		 * Parent folder, always the owner's own (composite FK `(folder_id, user_id)`). NULL = root
		 * of data/ section. NO ACTION: `deleteFolder` moves the folder's files (trashed ones
		 * included) to root before deleting it.
		 */
		folderId: text('folder_id'),
		/** When true, file content is included in AI chat context. */
		aiContext: boolean('ai_context').notNull().default(false),
		/**
		 * Soft-delete timestamp. When non-null, the file is trashed.
		 * All read paths must filter `WHERE deleted_at IS NULL`. Backs the
		 * "undo delete" affordance in the I/O Log and lowers the UX friction
		 * on destructive actions because delete is now reversible.
		 */
		deletedAt: timestamp('deleted_at', { withTimezone: true }),
		/**
		 * Tool call that created this file, if any. NULL for human-created files.
		 * Enables blast-radius queries ("what did this agent action produce?")
		 * and audit trails.
		 *
		 * A soft reference (`db/soft-references.ts`): no FK, because the provenance outlives the
		 * tool call, which ages out after 180 days. A dangling value means the trace expired.
		 */
		originToolCallId: text('origin_tool_call_id'),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
		updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
	},
	(table) => [
		index('desk_file_user_type_idx').on(table.userId, table.type).where(sql`${table.deletedAt} IS NULL`),
		index('desk_file_user_updated_idx').on(table.userId, table.updatedAt).where(sql`${table.deletedAt} IS NULL`),
		index('desk_file_user_folder_idx').on(table.userId, table.folderId).where(sql`${table.deletedAt} IS NULL`),
		// Backs the folder FK's check when a folder is deleted (trashed files included).
		index('desk_file_folder_idx').on(table.folderId),
		foreignKey({
			name: 'desk_file_folder_owner_fk',
			columns: [table.folderId, table.userId],
			foreignColumns: [folder.id, folder.userId],
		}),
		index('desk_file_ai_context_idx')
			.on(table.userId)
			.where(sql`${table.aiContext} = true AND ${table.deletedAt} IS NULL`),
	],
);
