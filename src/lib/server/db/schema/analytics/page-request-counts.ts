/**
 * PAGE REQUEST COUNTS — browser-shaped page requests a function rendered, as counters.
 *
 * Every tier is counted, confirmed or not, so this is the request count of rendered pages and
 * not an audience. It carries no identifier: below the `analytics` tier a render writes only
 * here, and the visit becomes an event row once its confirm ping arrives. Rows arrive in
 * batches from a Redis buffer (`analytics/page-request-buffer.ts`).
 */
import { sql } from 'drizzle-orm';
import { check, date, index, integer, text, unique } from 'drizzle-orm/pg-core';
import { analyticsSchema } from './events';

export const pageRequestCounts = analyticsSchema.table(
	'page_request_counts',
	{
		id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
		/** UTC day. */
		day: date('day', { mode: 'string' }).notNull(),
		route: text('route').notNull(),
		/** Edge country code; null when the edge could not place the address. */
		country: text('country'),
		requests: integer('requests').notNull(),
	},
	(table) => [
		unique('page_request_counts_day_route_country_uniq').on(table.day, table.route, table.country).nullsNotDistinct(),
		index('page_request_counts_day_idx').on(table.day),
		check('page_request_counts_requests', sql`${table.requests} > 0`),
		check('page_request_counts_route_len', sql`char_length(${table.route}) <= 256`),
		check('page_request_counts_country', sql`${table.country} IS NULL OR ${table.country} ~ '^[A-Z]{2}$'`),
	],
);

export type PageRequestCountInsert = typeof pageRequestCounts.$inferInsert;
