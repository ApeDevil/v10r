import { and, eq, gt, isNull } from 'drizzle-orm';
import { db } from '#lib/server/db/index.ts';
import { telegramVerificationTokens, userTelegramAccounts } from '#lib/server/db/schema/notifications/telegram.ts';
import { isUniqueViolation } from '#lib/server/db/shared/folder-tree.ts';
import { describeFailure } from '#lib/server/errors/index.ts';

export type LinkResult =
	| { status: 'invalid_token' }
	| { status: 'expired' }
	| { status: 'chat_taken' }
	| { status: 'linked'; userId: string };

/**
 * Validate a verification token and link a Telegram chat to the owning user.
 */
export async function linkTelegramAccount(opts: {
	token: string;
	chatId: string;
	username: string | null;
}): Promise<LinkResult> {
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

		await tx
			.insert(userTelegramAccounts)
			.values({
				id: crypto.randomUUID(),
				userId: claimed.userId,
				telegramChatId: chatId,
				telegramUsername: username,
			})
			.onConflictDoUpdate({
				target: userTelegramAccounts.userId,
				set: {
					telegramChatId: chatId,
					telegramUsername: username,
					isActive: true,
					linkedAt: new Date(),
				},
			});
		return claimed;
	});

	const verification = await claim.catch((error: unknown) => {
		if (isUniqueViolation(error)) return 'chat_taken' as const;
		throw error;
	});
	if (verification === 'chat_taken') return { status: 'chat_taken' };
	if (!verification) return { status: 'expired' };

	return { status: 'linked', userId: verification.userId };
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
