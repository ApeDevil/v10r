import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { user } from '#lib/server/db/schema/auth/_better-auth.ts';
import { telegramVerificationTokens, userTelegramAccounts } from '#lib/server/db/schema/notifications/telegram.ts';
import { makeUser } from '#lib/server/test/fixtures.ts';

let close: () => Promise<void>;

vi.mock('#lib/server/db/index.ts', async () => {
	const { createTestDb } = await import('#lib/server/test/db.ts');
	const { db, client } = await createTestDb();
	close = () => client.close();
	return { db };
});

const { db } = await import('#lib/server/db/index.ts');
const { linkTelegramAccount } = await import('./telegram-linking');

const FIRST = makeUser({ id: 'first-owner' });
const SECOND = makeUser({ id: 'other-owner' });

async function issueToken(token: string, userId: string, expiresAt = new Date(Date.now() + 60_000)) {
	await db.insert(telegramVerificationTokens).values({ id: token, token, userId, expiresAt });
}

beforeAll(async () => {
	await db.insert(user).values([FIRST, SECOND]);
});
afterAll(() => close());

describe('linkTelegramAccount', () => {
	it('links one chat however many messages present the same token', async () => {
		await issueToken('once', FIRST.id);

		const outcomes = await Promise.all(
			['chat-a', 'chat-b'].map((chatId) => linkTelegramAccount({ token: 'once', chatId, username: null })),
		);

		expect(outcomes.map((outcome) => outcome.status).sort()).toEqual(['expired', 'linked']);
		expect(await db.select().from(userTelegramAccounts)).toHaveLength(1);
	});

	it('refuses an expired token', async () => {
		await issueToken('late', SECOND.id, new Date(Date.now() - 1));
		expect(await linkTelegramAccount({ token: 'late', chatId: 'chat-c', username: null })).toEqual({
			status: 'expired',
		});
	});

	it('leaves the token usable when the chat already belongs to someone else', async () => {
		await issueToken('retry', SECOND.id);
		const [taken] = await db.select().from(userTelegramAccounts);

		expect(await linkTelegramAccount({ token: 'retry', chatId: taken.telegramChatId, username: null })).toEqual({
			status: 'chat_taken',
		});
		expect(await linkTelegramAccount({ token: 'retry', chatId: 'chat-d', username: null })).toEqual({
			status: 'linked',
			userId: SECOND.id,
		});
	});
});
