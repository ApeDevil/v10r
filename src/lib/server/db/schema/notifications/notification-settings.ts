/**
 * NOTIFICATION SETTINGS — Per-user notification preferences.
 * Controls which notification types are delivered via which channels.
 */
import { boolean, text, timestamp } from 'drizzle-orm/pg-core';
import { user } from '../auth/_better-auth';
import { notificationsSchema } from './notifications';

export const digestFrequencyEnum = notificationsSchema.enum('digest_frequency', [
	'instant',
	'daily',
	'weekly',
	'never',
]);

export const notificationSettings = notificationsSchema.table('notification_settings', {
	userId: text('user_id')
		.primaryKey()
		.references(() => user.id, { onDelete: 'cascade' }),

	emailMention: boolean('email_mention').notNull().default(false),
	emailComment: boolean('email_comment').notNull().default(false),
	emailSystem: boolean('email_system').notNull().default(false),
	emailSuccess: boolean('email_success').notNull().default(false),
	emailSecurity: boolean('email_security').notNull().default(true),
	emailFollow: boolean('email_follow').notNull().default(false),

	telegramMention: boolean('telegram_mention').notNull().default(false),
	telegramComment: boolean('telegram_comment').notNull().default(false),
	telegramSystem: boolean('telegram_system').notNull().default(false),
	telegramSecurity: boolean('telegram_security').notNull().default(true),
	telegramFollow: boolean('telegram_follow').notNull().default(false),

	discordMention: boolean('discord_mention').notNull().default(false),
	discordComment: boolean('discord_comment').notNull().default(false),
	discordSystem: boolean('discord_system').notNull().default(false),
	discordSecurity: boolean('discord_security').notNull().default(true),
	discordFollow: boolean('discord_follow').notNull().default(false),

	pushMention: boolean('push_mention').notNull().default(true),
	pushComment: boolean('push_comment').notNull().default(true),
	pushSystem: boolean('push_system').notNull().default(true),
	pushSecurity: boolean('push_security').notNull().default(true),
	pushFollow: boolean('push_follow').notNull().default(true),

	digestFrequency: digestFrequencyEnum('digest_frequency').notNull().default('daily'),
	/**
	 * When the last digest was sent. Doubles as the aggregation lower bound and
	 * as the idempotency fence: the digest job CLAIMS due users with a single
	 * conditional UPDATE on this column, so a double cron fire is a no-op.
	 * Null = never sent; the first run then looks back one interval.
	 */
	lastDigestAt: timestamp('last_digest_at', { withTimezone: true }),

	// Quiet hours (HH:MM format, null = disabled)
	quietStart: text('quiet_start'),
	quietEnd: text('quiet_end'),

	mutedUntil: timestamp('muted_until', { withTimezone: true }),

	updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});
