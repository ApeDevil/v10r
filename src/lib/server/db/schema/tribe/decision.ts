import { sql } from 'drizzle-orm';
import { check, foreignKey, index, smallint, text, timestamp } from 'drizzle-orm/pg-core';
import { AGE_LEVELS, type AgeLevel } from '../../../../tribe/age';
import { APPEAL_MAX_LENGTH, DECISION_EXPLANATION_MAX_LENGTH, TRIBE_DECISION_TYPES } from '../../../../tribe/reporting';
import { user } from '../auth/_better-auth';
import { actorAttributionEnum } from '../auth/actor-attribution';
import { tribePost } from './post';
import { tribeRating } from './rating';
import { tribeReportReasonEnum } from './report';
import { tribeSchema } from './schema';
import { tribe } from './tribe';

export const tribeDecisionTypeEnum = tribeSchema.enum('decision_type', TRIBE_DECISION_TYPES);

export const tribeDecision = tribeSchema.table(
	'decision',
	{
		id: text('id').primaryKey(),
		tribeId: text('tribe_id')
			.notNull()
			.references(() => tribe.id, { onDelete: 'cascade' }),
		postId: text('post_id'),
		ratingId: text('rating_id'),
		type: tribeDecisionTypeEnum('type').notNull(),
		decidedBy: text('decided_by').references(() => user.id, { onDelete: 'restrict' }),
		decidedByAttribution: actorAttributionEnum('decided_by_attribution').notNull(),
		decidedAt: timestamp('decided_at', { withTimezone: true }).notNull().defaultNow(),
		reason: tribeReportReasonEnum('reason'),
		explanation: text('explanation'),
		ageLevel: smallint('age_level').$type<AgeLevel>(),
		appeal: text('appeal'),
		appealedAt: timestamp('appealed_at', { withTimezone: true }),
		appealSettledAt: timestamp('appeal_settled_at', { withTimezone: true }),
	},
	(table) => [
		foreignKey({
			name: 'tribe_decision_post_fk',
			columns: [table.postId, table.tribeId],
			foreignColumns: [tribePost.id, tribePost.tribeId],
		}).onDelete('cascade'),
		foreignKey({
			name: 'tribe_decision_rating_fk',
			columns: [table.ratingId, table.tribeId],
			foreignColumns: [tribeRating.id, tribeRating.tribeId],
		}).onDelete('cascade'),
		index('tribe_decision_tribe_idx').on(table.tribeId, table.decidedAt),
		index('tribe_decision_post_idx').on(table.postId, table.decidedAt).where(sql`${table.postId} IS NOT NULL`),
		index('tribe_decision_rating_idx').on(table.ratingId, table.decidedAt).where(sql`${table.ratingId} IS NOT NULL`),
		index('tribe_decision_decided_by_idx').on(table.decidedBy),
		index('tribe_decision_open_appeals_idx')
			.on(table.appealedAt, table.id)
			.where(sql`${table.appealedAt} IS NOT NULL AND ${table.appealSettledAt} IS NULL`),
		check(
			'tribe_decision_target',
			sql`CASE WHEN ${table.type} IN ('age_raise', 'age_undo') THEN num_nonnulls(${table.postId}, ${table.ratingId}) = 0 WHEN ${table.type} IN ('dismiss', 'uphold') THEN num_nonnulls(${table.postId}, ${table.ratingId}) <= 1 ELSE num_nonnulls(${table.postId}, ${table.ratingId}) = 1 END`,
		),
		check(
			'tribe_decision_attribution',
			sql`(${table.decidedBy} IS NOT NULL) = (${table.decidedByAttribution} = 'known') AND ${table.decidedByAttribution} <> 'unknown'`,
		),
		check(
			'tribe_decision_person_required',
			sql`${table.type} IN ('hide', 'age_raise') OR ${table.decidedByAttribution} <> 'system'`,
		),
		check(
			'tribe_decision_why',
			sql`(${table.type} NOT IN ('hide', 'remove') OR ${table.reason} IS NOT NULL) AND (${table.decidedByAttribution} = 'system' OR ${table.explanation} IS NOT NULL)`,
		),
		check(
			'tribe_decision_explanation_len',
			sql`char_length(${table.explanation}) BETWEEN 1 AND ${DECISION_EXPLANATION_MAX_LENGTH}`.inlineParams(),
		),
		check(
			'tribe_decision_age_level',
			sql`(${table.type} IN ('age_raise', 'age_undo')) = (${table.ageLevel} IS NOT NULL) AND ${table.ageLevel} IN ${AGE_LEVELS}`.inlineParams(),
		),
		check(
			'tribe_decision_appeal',
			sql`(${table.appeal} IS NULL) = (${table.appealedAt} IS NULL) AND (${table.appealedAt} IS NULL OR ${table.type} IN ('hide', 'remove')) AND (${table.appealSettledAt} IS NULL OR ${table.appealedAt} IS NOT NULL)`,
		),
		check(
			'tribe_decision_appeal_len',
			sql`char_length(${table.appeal}) BETWEEN 1 AND ${APPEAL_MAX_LENGTH}`.inlineParams(),
		),
	],
);
