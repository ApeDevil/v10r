/**
 * Linking and unlinking the channels that carry notices out of the app.
 *
 * Each change is itself a security event: an audit row, and a notice to the channels that were
 * there before it. Somebody who links their own chat or removes the owner's is seen by the owner.
 */

import { and, eq, gt, isNull } from 'drizzle-orm';
import { recordAuditEvent } from '#lib/server/admin/index.ts';
import { db } from '#lib/server/db/index.ts';
import type { MessagingChannel } from '#lib/server/db/notifications/queries.ts';
import { user } from '#lib/server/db/schema/auth/_better-auth.ts';
import { userDiscordAccounts } from '#lib/server/db/schema/notifications/discord.ts';
import { telegramVerificationTokens, userTelegramAccounts } from '#lib/server/db/schema/notifications/telegram.ts';
import { isUniqueViolation } from '#lib/server/db/shared/folder-tree.ts';
import { describeFailure } from '#lib/server/errors/index.ts';
import type { NotificationChannel } from './router';
import { sendNotification, sendNotificationAndWait } from './send';

const CHANNEL_NAMES: Record<MessagingChannel, string> = { telegram: 'Telegram', discord: 'Discord' };
const MESSAGING_ACCOUNTS = { telegram: userTelegramAccounts, discord: userDiscordAccounts } as const;

type TelegramLinkResult =
	| { status: 'expired' }
	| { status: 'chat_taken' }
	| { status: 'already_linked' }
	| { status: 'linked'; userId: string };

type DiscordLinkResult = { status: 'account_taken' } | { status: 'already_linked' } | { status: 'linked' };

/** Rolls the token claim back, so the same link still works once the old chat is disconnected. */
class AlreadyLinked extends Error {}

async function recordChannelChange(
	userId: string,
	action: 'channel.linked' | 'channel.unlinked',
	channel: NotificationChannel,
): Promise<void> {
	const [owner] = await db.select({ email: user.email }).from(user).where(eq(user.id, userId)).limit(1);
	if (!owner) return;
	await recordAuditEvent({
		actorId: userId,
		actorEmail: owner.email,
		action,
		targetType: 'notifications.channel',
		targetId: channel,
	});
}

/** The link stands by now, so neither leg may fail it, nor keep the other from running. */
async function announceLinked(userId: string, channel: MessagingChannel): Promise<void> {
	const legs = await Promise.allSettled([
		recordChannelChange(userId, 'channel.linked', channel),
		sendNotification({
			userId,
			type: 'security',
			messageKey: 'notif_security_channel_linked',
			messageParams: { channel: CHANNEL_NAMES[channel] },
			exceptChannel: channel,
		}),
	]);
	for (const leg of legs) {
		if (leg.status === 'rejected') {
			console.error('[channel-linking] link not fully reported:', describeFailure(leg.reason));
		}
	}
}

/**
 * Link the Telegram chat that presented a verification token to the token's owner. A working link
 * is never replaced: it has to be disconnected first, which alerts the chat that loses it.
 */
export async function linkTelegramAccount(opts: {
	token: string;
	chatId: string;
	username: string | null;
}): Promise<TelegramLinkResult> {
	const { token, chatId, username } = opts;

	const claim = db.transaction(async (tx) => {
		const [claimed] = await tx
			.update(telegramVerificationTokens)
			.set({ usedAt: new Date() })
			.where(
				and(
					eq(telegramVerificationTokens.token, token),
					gt(telegramVerificationTokens.expiresAt, new Date()),
					isNull(telegramVerificationTokens.usedAt),
				),
			)
			.returning({ userId: telegramVerificationTokens.userId });
		if (!claimed) return null;

		const link = { telegramChatId: chatId, telegramUsername: username };
		const [linked] = await tx
			.insert(userTelegramAccounts)
			.values({ id: crypto.randomUUID(), userId: claimed.userId, ...link })
			.onConflictDoUpdate({
				target: userTelegramAccounts.userId,
				set: { ...link, isActive: true, reachedAt: null, linkedAt: new Date() },
				setWhere: eq(userTelegramAccounts.isActive, false),
			})
			.returning({ id: userTelegramAccounts.id });
		if (!linked) throw new AlreadyLinked();
		return claimed;
	});

	const verification = await claim.catch((error: unknown) => {
		if (error instanceof AlreadyLinked) return 'already_linked' as const;
		if (isUniqueViolation(error)) return 'chat_taken' as const;
		throw error;
	});
	if (verification === 'already_linked' || verification === 'chat_taken') return { status: verification };
	if (!verification) return { status: 'expired' };

	await announceLinked(verification.userId, 'telegram');
	return { status: 'linked', userId: verification.userId };
}

/** Link the Discord account an OAuth round trip has proven. The same rule: a working link is never replaced. */
export async function linkDiscordAccount(opts: {
	userId: string;
	discordUserId: string;
	username: string | null;
}): Promise<DiscordLinkResult> {
	const link = { discordUserId: opts.discordUserId, discordUsername: opts.username };
	const linked = await db
		.insert(userDiscordAccounts)
		.values({ id: crypto.randomUUID(), userId: opts.userId, ...link })
		.onConflictDoUpdate({
			target: userDiscordAccounts.userId,
			set: { ...link, isActive: true, reachedAt: null, linkedAt: new Date() },
			setWhere: eq(userDiscordAccounts.isActive, false),
		})
		.returning({ id: userDiscordAccounts.id })
		.catch((error: unknown) => {
			if (isUniqueViolation(error)) return 'account_taken' as const;
			throw error;
		});
	if (linked === 'account_taken') return { status: 'account_taken' };
	if (linked.length === 0) return { status: 'already_linked' };

	await announceLinked(opts.userId, 'discord');
	return { status: 'linked' };
}

/**
 * Remove a chat channel, after its own chat has been told. Without an audit row or a notice there is
 * no removal; a channel that does not answer cannot hold it up.
 */
export async function unlinkMessagingChannel(userId: string, channel: MessagingChannel): Promise<boolean> {
	const accounts = MESSAGING_ACCOUNTS[channel];
	const [account] = await db.select({ id: accounts.id }).from(accounts).where(eq(accounts.userId, userId)).limit(1);
	if (!account) return false;

	await recordChannelChange(userId, 'channel.unlinked', channel);
	await sendNotificationAndWait({
		userId,
		type: 'security',
		messageKey: 'notif_security_channel_unlinked',
		messageParams: { channel: CHANNEL_NAMES[channel] },
	});

	const removed = await db.delete(accounts).where(eq(accounts.id, account.id)).returning({ id: accounts.id });
	return removed.length > 0;
}

/** Call it before the subscription is stored: then the notice reaches every device but the new one. */
export async function announceNewPushDevice(userId: string): Promise<void> {
	await recordChannelChange(userId, 'channel.linked', 'push');
	await sendNotificationAndWait({ userId, type: 'security', messageKey: 'notif_security_push_device_added' });
}

/**
 * Send a plain-text message to a Telegram chat via the Bot API.
 * Logs errors instead of swallowing them.
 */
export async function sendTelegramMessage(botToken: string, chatId: string, text: string): Promise<void> {
	await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ chat_id: chatId, text }),
	}).catch((err) => console.error('[telegram] Failed to send message:', describeFailure(err)));
}
