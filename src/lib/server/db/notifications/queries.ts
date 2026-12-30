import { and, asc, count, desc, eq, inArray, sql } from 'drizzle-orm';
import type { NotificationType } from '#lib/types/db-enums.ts';
import { db } from '../index';
import { userDiscordAccounts } from '../schema/notifications/discord';
import { notifications } from '../schema/notifications/notifications';
import { pushSubscriptions } from '../schema/notifications/push-subscriptions';
import { userTelegramAccounts } from '../schema/notifications/telegram';

/** List notifications for a user, most recent first */
export async function getNotifications(userId: string, limit: number, offset: number) {
	return db
		.select()
		.from(notifications)
		.where(and(eq(notifications.userId, userId), sql`${notifications.archivedAt} IS NULL`))
		.orderBy(sql`${desc(notifications.createdAt)} nulls last`, desc(notifications.id))
		.limit(limit)
		.offset(offset);
}

export async function getUnreadCount(userId: string): Promise<number> {
	const [result] = await db
		.select({ count: count() })
		.from(notifications)
		.where(
			and(eq(notifications.userId, userId), eq(notifications.isRead, false), sql`${notifications.archivedAt} IS NULL`),
		);
	return result?.count ?? 0;
}

/**
 * Notifications created since `since`, oldest first — the digest body.
 *
 * Read AND unread are both included: a digest is a summary of the window, not
 * an inbox, and filtering to unread would make the mail contradict itself for
 * anyone who checked the app in between. `limit` bounds the render; the caller
 * reports the overflow rather than silently truncating.
 */
export async function getNotificationsSince(
	userId: string,
	since: Date,
	limit: number,
	types: readonly NotificationType[],
) {
	return db
		.select({
			id: notifications.id,
			type: notifications.type,
			messageKey: notifications.messageKey,
			messageParams: notifications.messageParams,
			createdAt: notifications.createdAt,
		})
		.from(notifications)
		.where(
			and(
				eq(notifications.userId, userId),
				sql`${notifications.createdAt} > ${since}`,
				inArray(notifications.type, [...types]),
				sql`${notifications.archivedAt} IS NULL`,
			),
		)
		.orderBy(sql`${asc(notifications.createdAt)} nulls first`, asc(notifications.id))
		.limit(limit);
}

export async function getPushSubscriptions(userId: string) {
	return db.select().from(pushSubscriptions).where(eq(pushSubscriptions.userId, userId));
}

export async function getMessagingLinks(userId: string): Promise<{ telegram: boolean; discord: boolean }> {
	const [[telegram], [discord]] = await Promise.all([
		db.select({ value: count() }).from(userTelegramAccounts).where(eq(userTelegramAccounts.userId, userId)),
		db.select({ value: count() }).from(userDiscordAccounts).where(eq(userDiscordAccounts.userId, userId)),
	]);
	return { telegram: (telegram?.value ?? 0) > 0, discord: (discord?.value ?? 0) > 0 };
}

/** Whether this browser already receives this user's pushes, so that registering it again is no change. */
export async function hasPushSubscription(userId: string, endpoint: string): Promise<boolean> {
	const known = await db
		.select({ id: pushSubscriptions.id })
		.from(pushSubscriptions)
		.where(and(eq(pushSubscriptions.userId, userId), eq(pushSubscriptions.endpoint, endpoint)))
		.limit(1);
	return known.length > 0;
}

export type MessagingChannel = 'telegram' | 'discord';

/** The chat channels a message can reach now: linked, and not refused by the provider since. */
export async function getReachableMessagingChannels(userId: string): Promise<Set<MessagingChannel>> {
	const [telegram, discord] = await Promise.all([
		db
			.select({ id: userTelegramAccounts.id })
			.from(userTelegramAccounts)
			.where(and(eq(userTelegramAccounts.userId, userId), eq(userTelegramAccounts.isActive, true))),
		db
			.select({ id: userDiscordAccounts.id })
			.from(userDiscordAccounts)
			.where(and(eq(userDiscordAccounts.userId, userId), eq(userDiscordAccounts.isActive, true))),
	]);
	const reachable = new Set<MessagingChannel>();
	if (telegram.length > 0) reachable.add('telegram');
	if (discord.length > 0) reachable.add('discord');
	return reachable;
}
