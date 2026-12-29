import { sql } from 'drizzle-orm';
import { check, index, text, timestamp, unique, uniqueIndex } from 'drizzle-orm/pg-core';
import { TRIBE_POST_MAX_LENGTH, TRIBE_POST_STATUSES } from '../../../../tribe/discussion';
import { user } from '../auth/_better-auth';
import { tribeSchema } from './schema';
import { tribe } from './tribe';

export const tribePostStatusEnum = tribeSchema.enum('post_status', TRIBE_POST_STATUSES);

export const tribePost = tribeSchema.table(
	'post',
	{
		id: text('id').primaryKey(),
		tribeId: text('tribe_id')
			.notNull()
			.references(() => tribe.id, { onDelete: 'cascade' }),
		authorId: text('author_id')
			.notNull()
			.references(() => user.id, { onDelete: 'restrict' }),
		body: text('body'),
		status: tribePostStatusEnum('status').notNull().default('visible'),
		clientNonce: text('client_nonce').notNull(),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
		editedAt: timestamp('edited_at', { withTimezone: true }),
		deletedAt: timestamp('deleted_at', { withTimezone: true }),
	},
	(table) => [
		unique('tribe_post_in_tribe_uniq').on(table.id, table.tribeId),
		uniqueIndex('tribe_post_nonce_uniq').on(table.authorId, table.tribeId, table.clientNonce),
		index('tribe_post_thread_idx').on(table.tribeId, table.createdAt, table.id).where(sql`${table.deletedAt} IS NULL`),
		check('tribe_post_body_len', sql`char_length(${table.body}) BETWEEN 1 AND ${TRIBE_POST_MAX_LENGTH}`.inlineParams()),
		check(
			'tribe_post_body_presence',
			sql`CASE WHEN ${table.deletedAt} IS NOT NULL THEN ${table.body} IS NULL ELSE ${table.body} IS NOT NULL OR ${table.status} = 'removed' END`,
		),
		check('tribe_post_nonce_len', sql`char_length(${table.clientNonce}) BETWEEN 8 AND 64`),
	],
);
