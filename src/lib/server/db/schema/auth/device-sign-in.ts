import { sql } from 'drizzle-orm';
import { check, index, integer, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';
import { authSchema, session, user } from './_better-auth';

export const deviceSignIn = authSchema.table(
	'device_sign_in',
	{
		id: text('id').primaryKey(),
		codeDigest: text('code_digest').notNull(),
		browserDigest: text('browser_digest').notNull(),
		requesterDevice: text('requester_device').notNull(),
		slot: integer('slot').notNull(),
		stage: text('stage').notNull().default('pending'),
		approverUserId: text('approver_user_id').references(() => user.id, { onDelete: 'cascade' }),
		approverSessionId: text('approver_session_id').references(() => session.id, { onDelete: 'set null' }),
		issuedSessionId: text('issued_session_id').references(() => session.id, { onDelete: 'set null' }),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
		decidedAt: timestamp('decided_at', { withTimezone: true }),
		expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
	},
	(table) => [
		uniqueIndex('auth_device_sign_in_code_unique').on(table.codeDigest),
		uniqueIndex('auth_device_sign_in_browser_unique').on(table.browserDigest),
		uniqueIndex('auth_device_sign_in_open_slot_unique').on(table.slot).where(sql`stage IN ('pending', 'claimed')`),
		index('auth_device_sign_in_approver_idx').on(table.approverUserId, table.decidedAt),
		index('auth_device_sign_in_approver_session_idx').on(table.approverSessionId),
		index('auth_device_sign_in_issued_session_idx').on(table.issuedSessionId),
		index('auth_device_sign_in_expires_idx').on(table.expiresAt),
		check(
			'auth_device_sign_in_stage_valid',
			sql`${table.stage} IN ('pending', 'claimed', 'approved', 'denied', 'redeemed', 'cancelled', 'expired')`,
		),
		check('auth_device_sign_in_slot_range', sql`${table.slot} >= 0 AND ${table.slot} < 100`),
		check(
			'auth_device_sign_in_approver_bound',
			sql`${table.stage} NOT IN ('claimed', 'approved', 'denied', 'redeemed') OR ${table.approverUserId} IS NOT NULL`,
		),
		check(
			'auth_device_sign_in_decided',
			sql`${table.stage} NOT IN ('approved', 'denied', 'redeemed') OR ${table.decidedAt} IS NOT NULL`,
		),
	],
);
