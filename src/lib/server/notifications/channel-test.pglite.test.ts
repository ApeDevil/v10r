import { eq } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { user } from '#lib/server/db/schema/auth/_better-auth.ts';
import { userDiscordAccounts } from '#lib/server/db/schema/notifications/discord.ts';
import { pushSubscriptions } from '#lib/server/db/schema/notifications/push-subscriptions.ts';
import { userTelegramAccounts } from '#lib/server/db/schema/notifications/telegram.ts';
import { userPreferences } from '#lib/server/db/schema/personalization/user-preferences.ts';
import { makeUser } from '#lib/server/test/fixtures.ts';
import { expectNoLinks, messageProviders } from './outgoing-messages.fixtures';

Object.assign(process.env, { TELEGRAM_BOT_TOKEN: 'test', DISCORD_BOT_TOKEN: 'test' });

let close: () => Promise<void>;
vi.mock('#lib/server/db/index.ts', async () => {
	const { createTestDb } = await import('#lib/server/test/db.ts');
	const { db, client } = await createTestDb();
	close = () => client.close();
	return { db };
});
vi.mock('#lib/server/cache/index.ts', () => ({ redis: null }));

const providers = messageProviders();
vi.stubGlobal('fetch', providers.fetch);

const { db } = await import('#lib/server/db/index.ts');
const { channelReaches } = await import('./channel-reach');
const { sendChannelTest } = await import('./channel-test');
const { linkDiscordAccount } = await import('./channel-linking');

let owner: ReturnType<typeof makeUser>;
let run = 0;

beforeEach(async () => {
	providers.clear();
	owner = makeUser({ id: `${++run}-tested` });
	await db.insert(user).values(owner);
	await db.insert(userTelegramAccounts).values({ id: owner.id, userId: owner.id, telegramChatId: `chat-${owner.id}` });
	await db.insert(userDiscordAccounts).values({ id: owner.id, userId: owner.id, discordUserId: `dm-${owner.id}` });
});
afterAll(() => {
	vi.unstubAllGlobals();
	return close();
});

const reachOf = async (channel: 'telegram' | 'discord' | 'push') => (await channelReaches(owner.id))[channel];

describe('the test message', () => {
	it.each(['telegram', 'discord'] as const)('counts %s only once the message was accepted', async (channel) => {
		expect(await reachOf(channel)).toBe('waiting');
		expect(await sendChannelTest(owner.id, channel)).toBe('accepted');
		expect(await reachOf(channel)).toBe('reached');
	});

	it.each([
		'telegram',
		'discord',
	] as const)('says that %s refused, and counts it again after the person let the bot in', async (channel) => {
		await sendChannelTest(owner.id, channel);
		providers.turnedAway.add(channel);
		expect(await sendChannelTest(owner.id, channel)).toBe('refused');
		expect(await reachOf(channel)).toBe('refused');

		providers.clear();
		expect(await sendChannelTest(owner.id, channel)).toBe('accepted');
		expect(await reachOf(channel)).toBe('reached');
	});

	it.each([
		'telegram',
		'discord',
	] as const)('leaves %s as it was while the service does not answer', async (channel) => {
		providers.refusing.add(channel);
		expect(await sendChannelTest(owner.id, channel)).toBe('unanswered');
		expect(await reachOf(channel)).toBe('waiting');
	});

	it.each(['en', 'de', 'ru'])('carries no link and says so in %s', async (locale) => {
		await db.insert(userPreferences).values({ userId: owner.id, locale });
		await sendChannelTest(owner.id, 'telegram');
		await sendChannelTest(owner.id, 'discord');
		expect(providers.sent).toHaveLength(2);
		expectNoLinks(providers.sent);
		for (const { text } of providers.sent)
			expect(text).toMatch(/never send a link|nie einen Link|никогда не присылаем ссыл/);
	});

	it('goes nowhere without a link', async () => {
		await db.delete(userTelegramAccounts).where(eq(userTelegramAccounts.userId, owner.id));
		expect(await sendChannelTest(owner.id, 'telegram')).toBe('not-linked');
		expect(await reachOf('telegram')).toBe('none');
		expect(providers.sent).toEqual([]);
	});

	it('starts over when another account is linked', async () => {
		await sendChannelTest(owner.id, 'discord');
		await db.update(userDiscordAccounts).set({ isActive: false }).where(eq(userDiscordAccounts.userId, owner.id));
		await linkDiscordAccount({ userId: owner.id, discordUserId: `new-${owner.id}`, username: null });
		expect(await reachOf('discord')).toBe('waiting');
	});

	it('counts a browser once its push service accepted a message', async () => {
		expect(await reachOf('push')).toBe('none');
		await db.insert(pushSubscriptions).values({
			id: owner.id,
			userId: owner.id,
			endpoint: `https://push.test/${owner.id}`,
			p256dh: 'key',
			auth: 'auth',
		});
		expect(await reachOf('push')).toBe('waiting');
		await db.update(pushSubscriptions).set({ lastUsedAt: new Date() }).where(eq(pushSubscriptions.userId, owner.id));
		expect(await reachOf('push')).toBe('reached');
	});
});
