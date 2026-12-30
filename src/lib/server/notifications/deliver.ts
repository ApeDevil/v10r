/**
 * Delivering claimed outbox rows: each one goes through its channel and reports back under the
 * claim's fence token. The sender uses it right after the event, the delivery job for what is left.
 */

import { and, eq, inArray } from 'drizzle-orm';
import { db } from '#lib/server/db/index.ts';
import { user } from '#lib/server/db/schema/auth/_better-auth.ts';
import { userDiscordAccounts } from '#lib/server/db/schema/notifications/discord.ts';
import { userTelegramAccounts } from '#lib/server/db/schema/notifications/telegram.ts';
import { userPreferences } from '#lib/server/db/schema/personalization/user-preferences.ts';
import { describeFailure } from '#lib/server/errors/index.ts';
import { getChannel } from './channels';
import { type ClaimedDelivery, claimDeliveriesOf, markFailed, markSent } from './outbox';
import { messageOf } from './render-message';

async function resolveRecipient(userId: string, channel: string): Promise<string | null> {
	if (channel === 'email') {
		const [u] = await db.select({ email: user.email }).from(user).where(eq(user.id, userId)).limit(1);
		return u?.email ?? null;
	}
	if (channel === 'telegram') {
		const [account] = await db
			.select({ chatId: userTelegramAccounts.telegramChatId })
			.from(userTelegramAccounts)
			.where(and(eq(userTelegramAccounts.userId, userId), eq(userTelegramAccounts.isActive, true)))
			.limit(1);
		return account?.chatId ?? null;
	}
	if (channel === 'discord') {
		const [account] = await db
			.select({ discordUserId: userDiscordAccounts.discordUserId })
			.from(userDiscordAccounts)
			.where(and(eq(userDiscordAccounts.userId, userId), eq(userDiscordAccounts.isActive, true)))
			.limit(1);
		return account?.discordUserId ?? null;
	}
	return null;
}

/** One query for the whole batch instead of one per row. Missing rows default to 'en'. */
async function resolveLocales(userIds: string[]): Promise<Map<string, string>> {
	const rows = await db
		.select({ userId: userPreferences.userId, locale: userPreferences.locale })
		.from(userPreferences)
		.where(inArray(userPreferences.userId, userIds));

	return new Map(rows.map((r) => [r.userId, r.locale ?? 'en']));
}

/** Deactivate a channel account the external service told us we can no longer reach. */
async function deactivateAccount(channel: string, userId: string): Promise<void> {
	const accounts =
		channel === 'telegram' ? userTelegramAccounts : channel === 'discord' ? userDiscordAccounts : undefined;
	if (!accounts) return;
	await db
		.update(accounts)
		.set({ isActive: false })
		.where(and(eq(accounts.userId, userId), eq(accounts.isActive, true)));
}

async function deliverOne(claim: ClaimedDelivery, locale: string): Promise<void> {
	const channel = getChannel(claim.channel);
	if (!channel) {
		await markFailed(claim, 'NO_CHANNEL', `No delivery channel registered: ${claim.channel}`, false);
		return;
	}

	const recipient = await resolveRecipient(claim.userId, claim.channel);
	if (!recipient) {
		await markFailed(claim, 'NO_RECIPIENT', `No ${claim.channel} recipient for user`, false);
		return;
	}

	const { subject, body } = messageOf(claim, locale);
	const result = await channel.send({
		to: recipient,
		subject,
		body: claim.bodyOverride ?? body,
		idempotencyKey: claim.id,
	});

	if (result.success) {
		await markSent(claim, result.providerMessageId);
		return;
	}

	await markFailed(
		claim,
		result.errorCode ?? 'UNKNOWN',
		result.errorMessage ?? 'Unknown error',
		result.retryable ?? false,
	);

	// 403 means the user blocked the bot / closed DMs — the address is dead, not the send.
	if (result.errorCode === '403') await deactivateAccount(claim.channel, claim.userId);
}

/** A throw stays with its own row: the others of the batch are claimed too and would wait for the reaper. */
async function deliverContained(claim: ClaimedDelivery, locale: string): Promise<void> {
	try {
		await deliverOne(claim, locale);
	} catch (err) {
		const message = describeFailure(err);
		console.error(`[notification-delivery] ${claim.id} (${claim.channel}) ${message}`);
		await markFailed(claim, 'WORKER_ERROR', message, true);
	}
}

/** One after another, so a long queue stays below the providers' rate limits. */
export async function deliverClaims(claims: ClaimedDelivery[]): Promise<number> {
	if (claims.length === 0) return 0;
	const locales = await resolveLocales([...new Set(claims.map((c) => c.userId))]);
	for (const claim of claims) await deliverContained(claim, locales.get(claim.userId) ?? 'en');
	return claims.length;
}

/**
 * Deliver what is scheduled for one notification now, its channels side by side: a channel that
 * hangs until its timeout holds up no other. What fails stays in the outbox for the delivery job.
 */
export async function deliverNotification(notificationId: string, locale: string): Promise<void> {
	const claims = await claimDeliveriesOf(notificationId);
	const outcomes = await Promise.allSettled(claims.map((claim) => deliverContained(claim, locale)));
	for (const outcome of outcomes) {
		if (outcome.status === 'rejected') {
			console.error('[notification-delivery] outcome not recorded:', describeFailure(outcome.reason));
		}
	}
}
