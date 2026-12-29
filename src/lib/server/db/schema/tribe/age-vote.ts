import { sql } from 'drizzle-orm';
import { check, index, primaryKey, smallint, text, timestamp } from 'drizzle-orm/pg-core';
import { VOTABLE_AGE_LEVELS, type VotableAgeLevel } from '../../../../tribe/age';
import { user } from '../auth/_better-auth';
import { tribeSchema } from './schema';
import { tribe } from './tribe';

export const tribeAgeVote = tribeSchema.table(
	'age_vote',
	{
		tribeId: text('tribe_id')
			.notNull()
			.references(() => tribe.id, { onDelete: 'cascade' }),
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		ageLevel: smallint('age_level').$type<VotableAgeLevel>().notNull(),
		castAt: timestamp('cast_at', { withTimezone: true }).notNull().defaultNow(),
	},
	(table) => [
		primaryKey({ name: 'tribe_age_vote_pk', columns: [table.tribeId, table.userId] }),
		index('tribe_age_vote_user_idx').on(table.userId),
		check('tribe_age_vote_level', sql`${table.ageLevel} IN ${VOTABLE_AGE_LEVELS}`.inlineParams()),
	],
);
