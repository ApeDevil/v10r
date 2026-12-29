import { sql } from 'drizzle-orm';
import { check, integer, smallint, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';
import { AGE_LEVELS, type AgeLevel } from '../../../../tribe/age';
import { MAX_STARS, MIN_STARS } from '../../../../tribe/rating';
import { SEED_ID_MAX_LENGTH, SEED_TYPE_MAX_LENGTH } from '../../../../tribe/seed';
import { tribeSchema } from './schema';

export const tribe = tribeSchema.table(
	'tribe',
	{
		id: text('id').primaryKey(),
		seedType: text('seed_type').notNull(),
		seedId: text('seed_id').notNull(),
		memberCount: integer('member_count').notNull().default(0),
		postCount: integer('post_count').notNull().default(0),
		ratingCount: integer('rating_count').notNull().default(0),
		ratingTotal: integer('rating_total').notNull().default(0),
		communityAgeLevel: smallint('community_age_level').$type<AgeLevel>().notNull().default(0),
		openedAt: timestamp('opened_at', { withTimezone: true }).notNull().defaultNow(),
		lastActivityAt: timestamp('last_activity_at', { withTimezone: true }).notNull().defaultNow(),
	},
	(table) => [
		uniqueIndex('tribe_seed_uniq').on(table.seedType, table.seedId),
		check(
			'tribe_seed_type_shape',
			sql`${table.seedType} ~ '^[a-z][a-z0-9-]*$' AND char_length(${table.seedType}) <= ${SEED_TYPE_MAX_LENGTH}`.inlineParams(),
		),
		check(
			'tribe_seed_id_shape',
			sql`${table.seedId} ~ '^[A-Za-z0-9._:/-]+$' AND char_length(${table.seedId}) <= ${SEED_ID_MAX_LENGTH}`.inlineParams(),
		),
		check(
			'tribe_counts_range',
			sql`${table.memberCount} >= 0 AND ${table.postCount} >= 0 AND ${table.ratingCount} >= 0`,
		),
		check(
			'tribe_rating_total_range',
			sql`${table.ratingTotal} BETWEEN ${table.ratingCount} * ${MIN_STARS} AND ${table.ratingCount} * ${MAX_STARS}`.inlineParams(),
		),
		check('tribe_community_age_level', sql`${table.communityAgeLevel} IN ${AGE_LEVELS}`.inlineParams()),
	],
);
