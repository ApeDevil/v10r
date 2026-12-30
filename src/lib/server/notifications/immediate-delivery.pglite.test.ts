import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { user } from '#lib/server/db/schema/auth/_better-auth.ts';
import { notificationDeliveries } from '#lib/server/db/schema/notifications/deliveries.ts';
import { userDiscordAccounts } from '#lib/server/db/schema/notifications/discord.ts';
import { notificationSettings } from '#lib/server/db/schema/notifications/notification-settings.ts';
import { userTelegramAccounts } from '#lib/server/db/schema/notifications/telegram.ts';
import { makeUser } from '#lib/server/test/fixtures.ts';
import { messageProviders, requestTail } from './outgoing-messages.fixtures';

Object.assign(process.env, {
	VERCEL: '1',
	RESEND_API_KEY: 'test',
	TELEGRAM_BOT_TOKEN: 'test',
	DISCORD_BOT_TOKEN: 'test',
});

const tail = vi.hoisted(() => ({ waitUntil: (_work: Promise<unknown>) => {} }));
vi.mock('@vercel/functions', () => ({ waitUntil: (work: Promise<unknown>) => tail.waitUntil(work) }));
const request = requestTail();
tail.waitUntil = request.waitUntil;

vi.mock('#lib/server/db/index.ts', async () => {
	const { createTestDb } = await import('#lib/server/test/db.ts');
	return { db: (await createTestDb()).db };
});
vi.mock('#lib/server/cache/index.ts', () => ({ redis: null }));

const providers = messageProviders();
vi.stubGlobal('fetch', providers.fetch);
afterAll(() => {
	vi.unstubAllGlobals();
});

const { db } = await import('#lib/server/db/index.ts');
const { platform } = await import('#lib/server/platform/index.ts');
const { notificationDelivery } = await import('#lib/server/jobs/notification-delivery.ts');
const { runDigest } = await import('./digest');
const { sendNotification } = await import('./send');

const READER = makeUser({ id: 'reader-of-chats' });

const notifyMention = () => sendNotification({ userId: READER.id, type: 'mention', messageKey: 'notif_mention' });

beforeAll(async () => {
	await db.insert(user).values(READER);
	await db.insert(userTelegramAccounts).values({ id: 't', userId: READER.id, telegramChatId: 'chat' });
	await db.insert(userDiscordAccounts).values({ id: 'd', userId: READER.id, discordUserId: 'dm' });
	await db.insert(notificationSettings).values({
		userId: READER.id,
		emailMention: true,
		telegramMention: true,
		discordMention: true,
		telegramFollow: true,
		discordFollow: true,
	});
});

beforeEach(async () => {
	providers.clear();
	await db.update(notificationSettings).set({ digestFrequency: 'daily', lastDigestAt: null });
});

describe('a notice on a platform that freezes after the response', () => {
	it.each([
		'instant',
		'daily',
		'weekly',
	] as const)('reaches Telegram and Discord before the request ends while email is set to %s, and never again', async (digestFrequency) => {
		await db.update(notificationSettings).set({ digestFrequency });
		expect(platform.persistent).toBe(false);

		await notifyMention();
		await request.finish();
		const atOnce = digestFrequency === 'instant' ? ['discord', 'email', 'telegram'] : ['discord', 'telegram'];
		expect(providers.channels()).toEqual(atOnce);

		await notificationDelivery();
		await notificationDelivery();
		expect(providers.channels()).toEqual(atOnce);
	});

	it('brings a new follower to the same channels as a mention', async () => {
		await sendNotification({ userId: READER.id, type: 'follow', messageKey: 'notif_follow' });
		await request.finish();
		expect(providers.channels()).toEqual(['discord', 'telegram']);
	});

	it('leaves the email to one daily summary', async () => {
		await notifyMention();
		await notifyMention();
		await request.finish();
		providers.clear();

		await runDigest('daily');
		await notificationDelivery();
		expect(providers.channels()).toEqual(['email']);
	});

	it('hands a refused message to the daily sweep and holds no other channel up', async () => {
		providers.refusing.add('telegram');
		const { id } = await notifyMention();
		await request.finish();
		expect(providers.channels()).toEqual(['discord']);

		providers.refusing.clear();
		await db
			.update(notificationDeliveries)
			.set({ nextAttemptAt: sql`now()` })
			.where(eq(notificationDeliveries.id, `${id}:telegram`));
		await notificationDelivery();
		await notificationDelivery();
		expect(providers.channels()).toEqual(['discord', 'telegram']);
	});

	it('sends each message once when the sweep overlaps the request', async () => {
		await notifyMention();
		await Promise.all([request.finish(), notificationDelivery()]);
		await notificationDelivery();
		expect(providers.channels()).toEqual(['discord', 'telegram']);
	});
});
