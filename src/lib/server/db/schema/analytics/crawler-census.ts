import { sql } from 'drizzle-orm';
import { check, date, index, integer, jsonb, timestamp } from 'drizzle-orm/pg-core';
import { analyticsSchema } from './events';

export interface CensusCount {
	value: string;
	total: number;
}

export interface CensusFold {
	records: number;
	weighted: boolean;
	by: Record<string, Record<string, number>>;
	combinations: Record<string, number>;
}

export interface CensusHealth {
	calls: number;
	durationMs: number;
	sources: Record<string, 'read' | 'refused' | 'failed' | 'skipped'>;
	failures: string[];
	fullHours: number;
	hours: number;
}

export const crawlerCensus = analyticsSchema.table(
	'crawler_census',
	{
		id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
		day: date('day', { mode: 'string' }).notNull().unique('crawler_census_day_uniq'),
		windowStart: timestamp('window_start', { withTimezone: true }).notNull(),
		windowEnd: timestamp('window_end', { withTimezone: true }).notNull(),
		requests: integer('requests'),
		fold: jsonb('fold').$type<CensusFold>().notNull(),
		topLists: jsonb('top_lists').$type<Record<string, CensusCount[]>>().notNull(),
		health: jsonb('health').$type<CensusHealth>().notNull(),
		takenAt: timestamp('taken_at', { withTimezone: true }).notNull().defaultNow(),
	},
	(table) => [
		index('crawler_census_day_idx').on(table.day.desc()),
		check('crawler_census_window', sql`${table.windowEnd} > ${table.windowStart}`),
		check('crawler_census_requests', sql`${table.requests} IS NULL OR ${table.requests} >= 0`),
	],
);

export type CrawlerCensusInsert = typeof crawlerCensus.$inferInsert;
export type CrawlerCensusRow = typeof crawlerCensus.$inferSelect;
