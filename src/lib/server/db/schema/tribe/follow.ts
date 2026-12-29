import { sql } from 'drizzle-orm';
import { index, primaryKey, text, timestamp } from 'drizzle-orm/pg-core';
import { user } from '../auth/_better-auth';
import { tribeSchema } from './schema';
import { tribe } from './tribe';

export const tribeFollow = tribeSchema.table(
	'follow',
	{
		tribeId: text('tribe_id')
			.notNull()
			.references(() => tribe.id, { onDelete: 'cascade' }),
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		followedAt: timestamp('followed_at', { withTimezone: true }).notNull().defaultNow(),
		noticeSentAt: timestamp('notice_sent_at', { withTimezone: true }),
	},
	(table) => [
		primaryKey({ name: 'tribe_follow_pk', columns: [table.tribeId, table.userId] }),
		index('tribe_follow_user_idx').on(table.userId),
		index('tribe_follow_unnotified_idx').on(table.tribeId, table.userId).where(sql`${table.noticeSentAt} IS NULL`),
	],
);
