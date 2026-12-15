/**
 * CROSS-DEVICE SIGN-IN — isolated demo accounts, their sessions, passkeys and session transfers.
 *
 * Nothing here touches `auth.*`: a demo account is not a v10r account, a demo session never
 * authenticates a v10r request, and a demo passkey is registered for a different relying-party
 * id than the site's own. Every row ends with its account, which the cleanup sweep deletes
 * once `expires_at` passes; secrets are stored only as SHA-256 digests.
 *
 * Capacity is a constraint, not a count: an account holds one of 300 global slots, a live session
 * one of six per account, a passkey one of five per account. Competing issuers that pick the same
 * slot collide on a unique index, so no interleaving can exceed a cap.
 */
import { sql } from 'drizzle-orm';
import { boolean, check, index, integer, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';
import { showcaseSchema } from './type-specimen';

export const crossDeviceAccount = showcaseSchema.table(
	'cross_device_account',
	{
		id: text('id').primaryKey(),
		label: text('label').notNull(),
		slot: integer('slot').notNull(),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
		expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
	},
	(table) => [
		index('cross_device_account_expires_idx').on(table.expiresAt),
		uniqueIndex('cross_device_account_slot_unique').on(table.slot),
		check('cross_device_account_slot_range', sql`${table.slot} >= 0 AND ${table.slot} < 300`),
	],
);

export const crossDeviceSession = showcaseSchema.table(
	'cross_device_session',
	{
		id: text('id').primaryKey(),
		accountId: text('account_id')
			.notNull()
			.references(() => crossDeviceAccount.id, { onDelete: 'cascade' }),
		tokenDigest: text('token_digest').notNull(),
		origin: text('origin').notNull(),
		deviceHint: text('device_hint').notNull(),
		slot: integer('slot').notNull(),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
		expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
		revokedAt: timestamp('revoked_at', { withTimezone: true }),
	},
	(table) => [
		uniqueIndex('cross_device_session_token_digest_unique').on(table.tokenDigest),
		index('cross_device_session_account_idx').on(table.accountId),
		uniqueIndex('cross_device_session_live_slot_unique')
			.on(table.accountId, table.slot)
			.where(sql`${table.revokedAt} IS NULL`),
		check('cross_device_session_slot_range', sql`${table.slot} >= 0 AND ${table.slot} < 6`),
		check('cross_device_session_origin_valid', sql`${table.origin} IN ('demo-start', 'passkey', 'transfer')`),
	],
);

export const crossDevicePasskey = showcaseSchema.table(
	'cross_device_passkey',
	{
		credentialId: text('credential_id').primaryKey(),
		accountId: text('account_id')
			.notNull()
			.references(() => crossDeviceAccount.id, { onDelete: 'cascade' }),
		publicKey: text('public_key').notNull(),
		counter: integer('counter').notNull().default(0),
		transports: text('transports').array().notNull().default(sql`'{}'::text[]`),
		deviceType: text('device_type').notNull(),
		backedUp: boolean('backed_up').notNull(),
		slot: integer('slot').notNull(),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
		lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
	},
	(table) => [
		index('cross_device_passkey_account_idx').on(table.accountId),
		uniqueIndex('cross_device_passkey_slot_unique').on(table.accountId, table.slot),
		check('cross_device_passkey_slot_range', sql`${table.slot} >= 0 AND ${table.slot} < 5`),
	],
);

export const crossDeviceChallenge = showcaseSchema.table(
	'cross_device_challenge',
	{
		id: text('id').primaryKey(),
		ceremony: text('ceremony').notNull(),
		challenge: text('challenge').notNull(),
		accountId: text('account_id').references(() => crossDeviceAccount.id, { onDelete: 'cascade' }),
		expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
	},
	(table) => [
		index('cross_device_challenge_expires_idx').on(table.expiresAt),
		check('cross_device_challenge_ceremony_valid', sql`${table.ceremony} IN ('registration', 'authentication')`),
	],
);

export const crossDeviceTransfer = showcaseSchema.table(
	'cross_device_transfer',
	{
		id: text('id').primaryKey(),
		accountId: text('account_id')
			.notNull()
			.references(() => crossDeviceAccount.id, { onDelete: 'cascade' }),
		initiatorSessionId: text('initiator_session_id')
			.notNull()
			.references(() => crossDeviceSession.id, { onDelete: 'cascade' }),
		handleDigest: text('handle_digest').notNull(),
		initiatorNetworkDigest: text('initiator_network_digest').notNull(),
		stage: text('stage').notNull().default('pending'),
		receiverDigest: text('receiver_digest'),
		receiverHint: text('receiver_hint'),
		sameNetwork: boolean('same_network'),
		codeDigest: text('code_digest'),
		wrongCodes: integer('wrong_codes').notNull().default(0),
		redeemedSessionId: text('redeemed_session_id').references(() => crossDeviceSession.id, {
			onDelete: 'set null',
		}),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
		expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
	},
	(table) => [
		uniqueIndex('cross_device_transfer_handle_digest_unique').on(table.handleDigest),
		index('cross_device_transfer_account_idx').on(table.accountId),
		check(
			'cross_device_transfer_stage_valid',
			sql`${table.stage} IN ('pending', 'claimed', 'approved', 'redeemed', 'cancelled', 'declined', 'mismatched')`,
		),
		check('cross_device_transfer_wrong_codes_cap', sql`${table.wrongCodes} <= 3`),
	],
);
