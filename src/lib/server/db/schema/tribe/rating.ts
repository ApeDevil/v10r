import { sql } from 'drizzle-orm';
import { check, index, smallint, text, timestamp, unique, uniqueIndex } from 'drizzle-orm/pg-core';
import { CRITIQUE_MAX_LENGTH, MAX_STARS, MIN_STARS } from '../../../../tribe/rating';
import { user } from '../auth/_better-auth';
import { tribePostStatusEnum } from './post';
import { tribeSchema } from './schema';
import { tribe } from './tribe';

export const tribeRating = tribeSchema.table(
	'rating',
	{
		id: text('id').primaryKey(),
		tribeId: text('tribe_id')
			.notNull()
			.references(() => tribe.id, { onDelete: 'cascade' }),
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'restrict' }),
		stars: smallint('stars').notNull(),
		critique: text('critique'),
		critiqueStatus: tribePostStatusEnum('critique_status').notNull().default('visible'),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
		updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
	},
	(table) => [
		unique('tribe_rating_in_tribe_uniq').on(table.id, table.tribeId),
		uniqueIndex('tribe_rating_person_uniq').on(table.userId, table.tribeId),
		index('tribe_rating_critiques_idx')
			.on(table.tribeId, table.updatedAt, table.id)
			.where(sql`${table.critique} IS NOT NULL`),
		check('tribe_rating_stars_range', sql`${table.stars} BETWEEN ${MIN_STARS} AND ${MAX_STARS}`.inlineParams()),
		check(
			'tribe_rating_critique_len',
			sql`char_length(${table.critique}) BETWEEN 1 AND ${CRITIQUE_MAX_LENGTH}`.inlineParams(),
		),
	],
);
