import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { adminAuditLog } from '#lib/server/db/schema/admin/index.ts';
import { user } from '#lib/server/db/schema/auth/_better-auth.ts';
import { userDiscordAccounts } from '#lib/server/db/schema/notifications/discord.ts';
import { notificationSettings } from '#lib/server/db/schema/notifications/notification-settings.ts';
import { telegramVerificationTokens, userTelegramAccounts } from '#lib/server/db/schema/notifications/telegram.ts';
import { makeUser } from '#lib/server/test/fixtures.ts';
import { expectNoLinks, messageProviders, requestTail } from './outgoing-messages.fixtures';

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

let close: () => Promise<void>;

vi.mock('#lib/server/db/index.ts', async () => {
	const { createTestDb } = await import('#lib/server/test/db.ts');
	const { db, client } = await createTestDb();
	close = () => client.close();
	return { db };
});
vi.mock('#lib/server/cache/index.ts', () => ({ redis: null }));
/** Every push the server hands over, and the devices it had stored by then. */
const pushes = vi.hoisted(() => ({ storedDevices: [] as number[] }));
vi.mock('./channels/web-push', () => ({
	WebPushChannel: class {
		async send({ to }: { to: string }) {
			const { getPushSubscriptions } = await import('#lib/server/db/notifications/queries.ts');
			pushes.storedDevices.push((await getPushSubscriptions(to)).length);
			return { success: true };
		}
	},
}));

const providers = messageProviders();
vi.stubGlobal('fetch', providers.fetch);

const { db } = await import('#lib/server/db/index.ts');
const { announceNewPushDevice, linkDiscordAccount, linkTelegramAccount, unlinkMessagingChannel } = await import(
	'./channel-linking'
);
const { createPushSubscription } = await import('#lib/server/db/notifications/mutations.ts');
const { notificationDelivery } = await import('#lib/server/jobs/notification-delivery.ts');

const FIRST = makeUser({ id: 'first-owner' });
const SECOND = makeUser({ id: 'other-owner' });

async function issueToken(token: string, userId: string, expiresAt = new Date(Date.now() + 60_000)) {
	await db.insert(telegramVerificationTokens).values({ id: token, token, userId, expiresAt });
}

beforeAll(async () => {
	await db.insert(user).values([FIRST, SECOND]);
});
afterAll(() => {
	vi.unstubAllGlobals();
	return close();
});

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

describe('a changed channel is a security event', () => {
	let owner: ReturnType<typeof makeUser>;
	let run = 0;

	const auditOf = async () =>
		(await db.select().from(adminAuditLog).where(eq(adminAuditLog.actorId, owner.id))).map(
			({ action, targetId }) => `${action} ${targetId}`,
		);
	const telegramLinks = () => db.select().from(userTelegramAccounts).where(eq(userTelegramAccounts.userId, owner.id));

	async function linkBoth() {
		await issueToken(`token-${owner.id}`, owner.id);
		await linkTelegramAccount({ token: `token-${owner.id}`, chatId: `chat-${owner.id}`, username: null });
		await linkDiscordAccount({ userId: owner.id, discordUserId: `dm-${owner.id}`, username: null });
		await request.finish();
		await db.delete(adminAuditLog);
		providers.clear();
		pushes.storedDevices.length = 0;
	}

	beforeEach(async () => {
		await request.finish();
		owner = makeUser({ id: `${++run}-channels` });
		await db.insert(user).values(owner);
		await db.delete(adminAuditLog);
		providers.clear();
		pushes.storedDevices.length = 0;
	});

	it('tells the channels that were there before about a new one, and not the new one', async () => {
		await issueToken('first-chat', owner.id);
		await linkTelegramAccount({ token: 'first-chat', chatId: 'owner-chat', username: null });
		await request.finish();
		expect(providers.channels()).toEqual(['email']);
		providers.clear();

		await linkDiscordAccount({ userId: owner.id, discordUserId: 'owner-dm', username: null });
		await request.finish();
		await notificationDelivery();
		expect(providers.channels()).toEqual(['email', 'telegram']);
		expect(providers.sent.find(({ channel }) => channel === 'telegram')).toMatchObject({
			to: 'owner-chat',
			text: expect.stringContaining('Discord was connected to your account'),
		});
		expectNoLinks(providers.sent.filter(({ channel }) => channel !== 'email'));
		expect(await auditOf()).toEqual(['channel.linked telegram', 'channel.linked discord']);
	});

	it('alerts a channel before it is unlinked, and every other one', async () => {
		await linkBoth();
		const linksWhenTold: number[] = [];
		vi.stubGlobal('fetch', async (input: string, init?: RequestInit) => {
			if (new URL(input).hostname === 'api.telegram.org') linksWhenTold.push((await telegramLinks()).length);
			return providers.fetch(input, init);
		});

		expect(await unlinkMessagingChannel(owner.id, 'telegram')).toBe(true);
		vi.stubGlobal('fetch', providers.fetch);

		expect(linksWhenTold).toEqual([1]);
		expect(await telegramLinks()).toEqual([]);
		expect(providers.channels()).toEqual(['discord', 'email', 'telegram']);
		expect(pushes.storedDevices).toHaveLength(1);
		expect(await auditOf()).toEqual(['channel.unlinked telegram']);
	});

	it('alerts every channel even when each security switch, mute and quiet hours say no', async () => {
		await linkBoth();
		await db
			.update(notificationSettings)
			.set({
				emailSecurity: false,
				telegramSecurity: false,
				discordSecurity: false,
				digestFrequency: 'never',
				mutedUntil: new Date(Date.now() + 60_000),
				quietStart: '00:00',
				quietEnd: '23:59',
			})
			.where(eq(notificationSettings.userId, owner.id));

		await unlinkMessagingChannel(owner.id, 'discord');
		expect(providers.channels()).toEqual(['discord', 'email', 'telegram']);
	});

	it.each([
		'telegram',
		'discord',
		'email',
	] as const)('unlinks, records and tells the others while %s does not answer', async (failing) => {
		await linkBoth();
		providers.refusing.add(failing);

		expect(await unlinkMessagingChannel(owner.id, 'telegram')).toBe(true);
		expect(providers.channels()).toEqual(['discord', 'email', 'telegram'].filter((channel) => channel !== failing));
		expect(await auditOf()).toEqual(['channel.unlinked telegram']);
	});

	it('tells nobody when there is nothing to unlink', async () => {
		expect(await unlinkMessagingChannel(owner.id, 'telegram')).toBe(false);
		expect(providers.sent).toEqual([]);
		expect(await auditOf()).toEqual([]);
	});

	it('never replaces a working chat, and keeps the token for after it is disconnected', async () => {
		await linkBoth();
		await issueToken(`takeover-${owner.id}`, owner.id);
		const takeOver = () =>
			linkTelegramAccount({ token: `takeover-${owner.id}`, chatId: `other-${owner.id}`, username: null });

		expect(await takeOver()).toEqual({ status: 'already_linked' });
		expect(await linkDiscordAccount({ userId: owner.id, discordUserId: 'other', username: null })).toEqual({
			status: 'already_linked',
		});
		expect(await telegramLinks()).toMatchObject([{ telegramChatId: `chat-${owner.id}` }]);

		await unlinkMessagingChannel(owner.id, 'telegram');
		expect(await takeOver()).toEqual({ status: 'linked', userId: owner.id });
	});

	it('takes over a chat link the provider has refused since', async () => {
		await linkBoth();
		await db.update(userDiscordAccounts).set({ isActive: false }).where(eq(userDiscordAccounts.userId, owner.id));
		expect(await linkDiscordAccount({ userId: owner.id, discordUserId: `new-${owner.id}`, username: null })).toEqual({
			status: 'linked',
		});
	});

	it('refuses a Discord account that belongs to someone else', async () => {
		await linkDiscordAccount({ userId: FIRST.id, discordUserId: `shared-${owner.id}`, username: null });
		await db.delete(userDiscordAccounts).where(eq(userDiscordAccounts.userId, owner.id));
		expect(await linkDiscordAccount({ userId: owner.id, discordUserId: `shared-${owner.id}`, username: null })).toEqual(
			{ status: 'account_taken' },
		);
	});

	it('tells every channel about a new push device before the device is stored', async () => {
		await linkBoth();
		const device = (endpoint: string) => ({ endpoint, p256dh: 'key', auth: 'auth' });
		await createPushSubscription(owner.id, device(`https://push.test/${owner.id}/first`));

		await announceNewPushDevice(owner.id);
		await createPushSubscription(owner.id, device(`https://push.test/${owner.id}/second`));
		await request.finish();

		expect(providers.channels()).toEqual(['discord', 'email', 'telegram']);
		expect(pushes.storedDevices).toEqual([1]);
		expect(await auditOf()).toEqual(['channel.linked push']);
	});
});
