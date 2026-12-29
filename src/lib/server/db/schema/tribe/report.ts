import { sql } from 'drizzle-orm';
import { check, foreignKey, index, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';
import { REPORT_NOTE_MAX_LENGTH, TRIBE_REPORT_REASONS, TRIBE_REPORT_STATUSES } from '../../../../tribe/reporting';
import { user } from '../auth/_better-auth';
import { tribePost } from './post';
import { tribeRating } from './rating';
import { tribeSchema } from './schema';
import { tribe } from './tribe';

export const tribeReportReasonEnum = tribeSchema.enum('report_reason', TRIBE_REPORT_REASONS);
export const tribeReportStatusEnum = tribeSchema.enum('report_status', TRIBE_REPORT_STATUSES);

export const tribeReport = tribeSchema.table(
	'report',
	{
		id: text('id').primaryKey(),
		tribeId: text('tribe_id')
			.notNull()
			.references(() => tribe.id, { onDelete: 'cascade' }),
		postId: text('post_id'),
		ratingId: text('rating_id'),
		reporterId: text('reporter_id').references(() => user.id, { onDelete: 'restrict' }),
		reason: tribeReportReasonEnum('reason').notNull(),
		note: text('note'),
		status: tribeReportStatusEnum('status').notNull().default('open'),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
		settledAt: timestamp('settled_at', { withTimezone: true }),
	},
	(table) => [
		foreignKey({
			name: 'tribe_report_post_fk',
			columns: [table.postId, table.tribeId],
			foreignColumns: [tribePost.id, tribePost.tribeId],
		}).onDelete('cascade'),
		foreignKey({
			name: 'tribe_report_rating_fk',
			columns: [table.ratingId, table.tribeId],
			foreignColumns: [tribeRating.id, tribeRating.tribeId],
		}).onDelete('cascade'),
		uniqueIndex('tribe_report_post_person_uniq')
			.on(table.postId, table.reporterId)
			.where(sql`${table.postId} IS NOT NULL`),
		uniqueIndex('tribe_report_rating_person_uniq')
			.on(table.ratingId, table.reporterId)
			.where(sql`${table.ratingId} IS NOT NULL`),
		uniqueIndex('tribe_report_seed_person_uniq')
			.on(table.tribeId, table.reporterId)
			.where(sql`${table.postId} IS NULL AND ${table.ratingId} IS NULL`),
		index('tribe_report_reporter_idx').on(table.reporterId, table.status),
		index('tribe_report_queue_idx').on(table.createdAt, table.id).where(sql`${table.status} = 'open'`),
		index('tribe_report_urgent_idx')
			.on(table.createdAt, table.id)
			.where(sql`${table.status} = 'open' AND ${table.reason} = 'child_safety'`),
		check('tribe_report_one_target', sql`num_nonnulls(${table.postId}, ${table.ratingId}) <= 1`),
		check(
			'tribe_report_note_len',
			sql`char_length(${table.note}) BETWEEN 1 AND ${REPORT_NOTE_MAX_LENGTH}`.inlineParams(),
		),
		check('tribe_report_settlement', sql`(${table.status} = 'open') = (${table.settledAt} IS NULL)`),
	],
);
