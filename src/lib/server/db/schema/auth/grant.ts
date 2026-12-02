/**
 * AUTH GRANT — Admin-granted, revocable capabilities.
 * One row per (userId, kind); active when revoked_at IS NULL.
 * v1 supports kind='blog-author'; add new kinds by extending grantKindEnum.
 *
 * Grantor and revoker are historical actors (`actor-attribution.ts`): a nullable RESTRICT
 * reference plus its attribution, so an erased admin reads as `erased`, never as another admin.
 *
 * Notification: notifiedAt is NULL until the "you now have X access" Toast has been
 * shown on a real desk visit; the client then acknowledges it, which stamps the time.
 */
import { sql } from 'drizzle-orm';
import { check, index, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';
import { authSchema, user } from './_better-auth';
import { actorAttributionEnum } from './actor-attribution';

export const grantKindEnum = authSchema.enum('grant_kind', ['blog-author']);

export const grant = authSchema.table(
	'grant',
	{
		id: text('id').primaryKey(),
		userId: text('user_id')
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		kind: grantKindEnum('kind').notNull(),
		grantedAt: timestamp('granted_at', { withTimezone: true }).notNull().defaultNow(),
		grantedBy: text('granted_by').references(() => user.id, { onDelete: 'restrict' }),
		grantedByAttribution: actorAttributionEnum('granted_by_attribution').notNull().default('known'),
		revokedAt: timestamp('revoked_at', { withTimezone: true }),
		revokedBy: text('revoked_by').references(() => user.id, { onDelete: 'restrict' }),
		/** NULL exactly while the grant is not revoked. */
		revokedByAttribution: actorAttributionEnum('revoked_by_attribution'),
		notifiedAt: timestamp('notified_at', { withTimezone: true }),
	},
	(table) => [
		uniqueIndex('auth_grant_active_uniq').on(table.userId, table.kind).where(sql`revoked_at IS NULL`),
		index('auth_grant_kind_active_idx').on(table.kind).where(sql`revoked_at IS NULL`),
		index('auth_grant_user_idx').on(table.userId),
		index('auth_grant_granted_by_idx').on(table.grantedBy),
		index('auth_grant_revoked_by_idx').on(table.revokedBy),
		check(
			'auth_grant_granted_by_attribution',
			sql`(${table.grantedBy} IS NOT NULL) = (${table.grantedByAttribution} = 'known') AND ${table.grantedByAttribution} <> 'system'`,
		),
		check(
			'auth_grant_revoked_by_attribution',
			sql`(${table.revokedAt} IS NULL) = (${table.revokedByAttribution} IS NULL) AND (${table.revokedBy} IS NOT NULL) = (${table.revokedByAttribution} IS NOT DISTINCT FROM 'known') AND ${table.revokedByAttribution} IS DISTINCT FROM 'system'`,
		),
	],
);
