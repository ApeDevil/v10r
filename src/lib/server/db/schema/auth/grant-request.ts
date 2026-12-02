/**
 * AUTH GRANT REQUEST — Self-service queue for capability grants.
 * Partial UNIQUE (user_id, kind) WHERE status='pending' enforces one open
 * request per user per kind. Approved/denied rows stay for audit.
 *
 * Auto-expiry: a cron job moves pending rows older than 14 days to `expired`, attributed to
 * `system`. Expiry is its own status, not a denial, and NULL `resolved_by` alone means nothing:
 * the attribution says whether the resolver is known, erased, the system, or was never recorded
 * (rows from before attribution, `unknown`). See `actor-attribution.ts`.
 */
import { sql } from 'drizzle-orm';
import { check, index, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';
import { authSchema, user } from './_better-auth';
import { actorAttributionEnum } from './actor-attribution';
import { grantKindEnum } from './grant';

export const grantRequestStatusEnum = authSchema.enum('grant_request_status', [
	'pending',
	'approved',
	'denied',
	'expired',
]);

export const grantRequest = authSchema.table(
	'grant_request',
	{
		id: text('id').primaryKey(),
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		kind: grantKindEnum('kind').notNull(),
		status: grantRequestStatusEnum('status').notNull().default('pending'),
		message: text('message'),
		requestedAt: timestamp('requested_at', { withTimezone: true }).notNull().defaultNow(),
		resolvedAt: timestamp('resolved_at', { withTimezone: true }),
		resolvedBy: text('resolved_by').references(() => user.id, { onDelete: 'restrict' }),
		/** NULL exactly while the request is pending. */
		resolvedByAttribution: actorAttributionEnum('resolved_by_attribution'),
	},
	(table) => [
		uniqueIndex('auth_grant_request_pending_uniq').on(table.userId, table.kind).where(sql`status = 'pending'`),
		index('auth_grant_request_queue_idx').on(table.requestedAt).where(sql`status = 'pending'`),
		index('auth_grant_request_user_idx').on(table.userId),
		index('auth_grant_request_resolved_by_idx').on(table.resolvedBy),
		check(
			'auth_grant_request_resolution',
			sql`(${table.status} = 'pending') = (${table.resolvedAt} IS NULL) AND (${table.resolvedAt} IS NULL) = (${table.resolvedByAttribution} IS NULL) AND (${table.resolvedBy} IS NOT NULL) = (${table.resolvedByAttribution} IS NOT DISTINCT FROM 'known') AND (${table.status} = 'expired') = (${table.resolvedByAttribution} IS NOT DISTINCT FROM 'system')`,
		),
	],
);
