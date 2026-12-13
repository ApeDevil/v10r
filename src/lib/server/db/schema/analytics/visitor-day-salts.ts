/**
 * VISITOR DAY SALTS — one random salt per UTC day, the only thing that links a connection to
 * its consented analytics rows.
 *
 * The visitor key of a day is `HMAC(analytics-visitor subkey, salt)`. Once the salt row is
 * swept (`visitor-day-salts` in `retention/schedule.ts`), nobody — the operator included —
 * can recompute that day's visitor ids from an IP address and User-Agent, so the rows of
 * that day no longer identify a connection (GDPR Art 11(1)).
 */
import { sql } from 'drizzle-orm';
import { check, date, text, timestamp } from 'drizzle-orm/pg-core';
import { analyticsSchema } from './events';

export const visitorDaySalts = analyticsSchema.table(
	'visitor_day_salts',
	{
		/** UTC day the salt keys. */
		day: date('day', { mode: 'string' }).primaryKey(),
		salt: text('salt').notNull(),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
	},
	(table) => [check('visitor_day_salts_salt', sql`${table.salt} ~ '^[0-9a-f]{64}$'`)],
);
