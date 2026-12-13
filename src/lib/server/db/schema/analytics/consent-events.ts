/**
 * CONSENT EVENTS — Append-only audit log for consent changes (GDPR Art 7(1)).
 * Records every grant and change of consent. There is no separate withdrawal action: a
 * withdrawal is recorded as a `change` whose `tier_after` is lower than `tier_before`.
 *
 * A record holds no visitor key: the time, the action and the tiers, read against the banner
 * and policy deployed at that time, are what Art 7(1) asks to demonstrate. `visitor_id` and
 * `ua_hash` stay nullable for rows written before #198, which age out on the consent window.
 */
import { index, integer, text, timestamp } from 'drizzle-orm/pg-core';
import { analyticsSchema, consentTierEnum } from './events';

export const consentActionEnum = analyticsSchema.enum('consent_action', ['grant', 'change']);

export const consentEvents = analyticsSchema.table(
	'consent_events',
	{
		id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
		visitorId: text('visitor_id'),
		action: consentActionEnum('action').notNull(),
		tierBefore: consentTierEnum('tier_before'),
		tierAfter: consentTierEnum('tier_after').notNull(),
		uaHash: text('ua_hash'),
		timestamp: timestamp('timestamp', { withTimezone: true }).notNull().defaultNow(),
	},
	(table) => [
		index('consent_events_visitor_idx').on(table.visitorId),
		index('consent_events_timestamp_idx').on(table.timestamp),
	],
);
