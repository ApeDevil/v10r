/** Whether a message gets through to a linked chat, as the provider's own answers say. */

import { and, count, eq, isNull, max, or } from 'drizzle-orm';
import type { ChannelReach, SetupChannel } from '#lib/account-setup/account-setup.ts';
import { db } from '#lib/server/db/index.ts';
import type { MessagingChannel } from '#lib/server/db/notifications/queries.ts';
import { userDiscordAccounts } from '#lib/server/db/schema/notifications/discord.ts';
import { pushSubscriptions } from '#lib/server/db/schema/notifications/push-subscriptions.ts';
import { userTelegramAccounts } from '#lib/server/db/schema/notifications/telegram.ts';

const CHATS = {
	telegram: { accounts: userTelegramAccounts, address: userTelegramAccounts.telegramChatId },
	discord: { accounts: userDiscordAccounts, address: userDiscordAccounts.discordUserId },
} as const;

export function isMessagingChannel(channel: string): channel is MessagingChannel {
	return Object.hasOwn(CHATS, channel);
}

export async function linkedChatAddress(channel: MessagingChannel, userId: string): Promise<string | null> {
	const { accounts, address } = CHATS[channel];
	const [chat] = await db.select({ address }).from(accounts).where(eq(accounts.userId, userId)).limit(1);
	return chat?.address ?? null;
}

/** The provider accepted a message for this address. Once that is known, further messages write nothing. */
export async function recordReached(channel: MessagingChannel, userId: string, reached: string): Promise<void> {
	const { accounts, address } = CHATS[channel];
	await db
		.update(accounts)
		.set({ isActive: true, reachedAt: new Date() })
		.where(
			and(
				eq(accounts.userId, userId),
				eq(address, reached),
				or(isNull(accounts.reachedAt), eq(accounts.isActive, false)),
			),
		);
}

/** The provider refused for good: the person blocked the bot, closed direct messages or left the shared server. */
export async function recordRefused(channel: MessagingChannel, userId: string, refused: string): Promise<void> {
	const { accounts, address } = CHATS[channel];
	await db
		.update(accounts)
		.set({ isActive: false, reachedAt: null })
		.where(and(eq(accounts.userId, userId), eq(address, refused)));
}

async function chatReach(channel: MessagingChannel, userId: string): Promise<ChannelReach> {
	const { accounts } = CHATS[channel];
	const [chat] = await db
		.select({ isActive: accounts.isActive, reachedAt: accounts.reachedAt })
		.from(accounts)
		.where(eq(accounts.userId, userId))
		.limit(1);
	if (!chat) return 'none';
	if (!chat.isActive) return 'refused';
	return chat.reachedAt ? 'reached' : 'waiting';
}

/** A device whose push service refuses for good is removed, so push is never `refused`. */
async function pushReach(userId: string): Promise<ChannelReach> {
	const [devices] = await db
		.select({ linked: count(), lastAccepted: max(pushSubscriptions.lastUsedAt) })
		.from(pushSubscriptions)
		.where(eq(pushSubscriptions.userId, userId));
	if (!devices?.linked) return 'none';
	return devices.lastAccepted ? 'reached' : 'waiting';
}

export async function channelReaches(userId: string): Promise<Record<SetupChannel, ChannelReach>> {
	const [push, telegram, discord] = await Promise.all([
		pushReach(userId),
		chatReach('telegram', userId),
		chatReach('discord', userId),
	]);
	return { push, telegram, discord };
}
