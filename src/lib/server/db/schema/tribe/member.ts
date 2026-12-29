import { index, primaryKey, text, timestamp } from 'drizzle-orm/pg-core';
import { user } from '../auth/_better-auth';
import { tribeSchema } from './schema';
import { tribe } from './tribe';

export const tribeMember = tribeSchema.table(
	'member',
	{
		tribeId: text('tribe_id')
			.notNull()
			.references(() => tribe.id, { onDelete: 'cascade' }),
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'restrict' }),
		joinedAt: timestamp('joined_at', { withTimezone: true }).notNull().defaultNow(),
		lastVisitedAt: timestamp('last_visited_at', { withTimezone: true }).notNull().defaultNow(),
	},
	(table) => [
		primaryKey({ name: 'tribe_member_pk', columns: [table.tribeId, table.userId] }),
		index('tribe_member_user_idx').on(table.userId),
	],
);
