import { globSync, readFileSync } from 'node:fs';
import { eq } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { user } from '#lib/server/db/schema/auth/_better-auth.ts';
import { notificationSettings } from '#lib/server/db/schema/notifications/notification-settings.ts';
import { isPlaceholderAddress, newPlaceholderAddress } from '#lib/server/db/user/placeholder-address.ts';
import { makeUser } from '#lib/server/test/fixtures.ts';
import { NOTIFICATION_TYPES } from '#lib/types/db-enums.ts';
import { AuthBrowser } from '../auth/auth-browser.fixtures';
import { SyntheticDiscord, SyntheticTelegram, TELEGRAM_TEST_CLIENT_ID } from '../auth/messenger-sign-in.fixtures';
import { newSoftwareAuthenticator } from '../auth/software-authenticator.fixtures';
import { messageProviders, requestTail } from './outgoing-messages.fixtures';

const ORIGIN = 'https://www.v10r.test';
Object.assign(process.env, {
	BETTER_AUTH_URL: ORIGIN,
	GITHUB_CLIENT_ID: 'test',
	GITHUB_CLIENT_SECRET: 'test',
	GOOGLE_CLIENT_ID: 'test',
	GOOGLE_CLIENT_SECRET: 'test',
	DISCORD_CLIENT_ID: 'test',
	DISCORD_CLIENT_SECRET: 'test',
	TELEGRAM_CLIENT_ID: TELEGRAM_TEST_CLIENT_ID,
	TELEGRAM_CLIENT_SECRET: 'test',
	RESEND_API_KEY: 'test',
	VERCEL: '1',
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
vi.mock('$app/env', () => ({ dev: false, building: false, browser: false }));

const outgoing = messageProviders();
const telegram = await SyntheticTelegram.open();
const discord = new SyntheticDiscord();
vi.stubGlobal('fetch', async (input: string | URL | Request, init?: RequestInit) => {
	const url = new URL(input instanceof Request ? input.url : input);
	return (
		discord.answer(url) ?? (await telegram.answer(url, new Request(input, init))) ?? (await outgoing.fetch(input, init))
	);
});
afterAll(() => {
	vi.unstubAllGlobals();
});

const { auth } = await import('#lib/server/auth/index.ts');
const { sendAuthEmail } = await import('#lib/server/auth/send-auth-email.ts');
const { db } = await import('#lib/server/db/index.ts');
const { notificationDelivery } = await import('#lib/server/jobs/notification-delivery.ts');
const { EmailChannel } = await import('./channels/email');
const { runDigest } = await import('./digest');
const { createDeliveries } = await import('./outbox');
const { sendNotification } = await import('./send');

const EVERY_EMAIL_ON = {
	emailMention: true,
	emailComment: true,
	emailSystem: true,
	emailSuccess: true,
	emailSecurity: true,
	emailFollow: true,
	digestFrequency: 'instant',
} as const;

async function noticeOfEveryType(userId: string): Promise<string[]> {
	const ids: string[] = [];
	for (const type of NOTIFICATION_TYPES) {
		ids.push((await sendNotification({ userId, type, messageKey: `notif_${type}` })).id);
	}
	await request.finish();
	return ids;
}

let person = 7000;
beforeEach(() => {
	person += 1;
	discord.person = telegram.person = { id: String(person), name: `Maki ${person}` };
	outgoing.clear();
});

describe.each(['discord', 'telegram'] as const)('an account that %s gave no address', (provider) => {
	async function openAccount() {
		const browser = new AuthBrowser(auth.handler, ORIGIN, []);
		const started = await browser.post('/sign-in/social', { provider, callbackURL: '/account' });
		const state = new URL(((await started.json()) as { url: string }).url).searchParams.get('state') ?? '';
		await browser.get(`/callback/${provider}?${new URLSearchParams({ code: 'code', state })}`);
		const [opened] = await db
			.select()
			.from(user)
			.where(eq(user.name, `Maki ${person}`));
		expect(isPlaceholderAddress(opened.email)).toBe(true);
		return { browser, ...opened };
	}

	it('is sent no email by any sign-in, notice, digest or sweep, with every email switched on', async () => {
		const { browser, id: userId, email } = await openAccount();
		await db
			.insert(notificationSettings)
			.values({ userId, ...EVERY_EMAIL_ON })
			.onConflictDoUpdate({ target: notificationSettings.userId, set: EVERY_EMAIL_ON });

		await browser.post('/email-otp/send-verification-otp', { email, type: 'sign-in' });
		await browser.post('/sign-in/magic-link', { email, callbackURL: '/account' });
		expect((await browser.addPasskey(newSoftwareAuthenticator())).status).toBe(200);
		const notices = await noticeOfEveryType(userId);
		await db.update(notificationSettings).set({ digestFrequency: 'daily' });
		await runDigest('daily');
		await db.update(notificationSettings).set({ digestFrequency: 'weekly', lastDigestAt: null });
		await runDigest('weekly');
		await createDeliveries(notices[0], ['email']);
		await notificationDelivery();

		expect(outgoing.attempts).toEqual([]);
	});
});

describe('the same steps with a real address', () => {
	it('do send email', async () => {
		const reader = makeUser({ id: `reader-${person}`, emailVerified: true });
		await db.insert(user).values(reader);
		await db.insert(notificationSettings).values({ userId: reader.id, ...EVERY_EMAIL_ON });
		await noticeOfEveryType(reader.id);
		expect(outgoing.sent).toHaveLength(NOTIFICATION_TYPES.length);
		expect(new Set(outgoing.sent.map(({ to }) => to))).toEqual(new Set([reader.email]));
	});
});

describe('the code that can send email', () => {
	it('is two functions, and each refuses a placeholder', async () => {
		const senders = globSync('src/**/*.{ts,svelte}')
			.filter((file) => !/\.(test|fixtures?)\.ts$/.test(file) && !file.includes('/paraglide/'))
			.filter((file) => /api\.resend\.com|nodemailer|smtp:/.test(readFileSync(file, 'utf8')));
		expect(senders.sort()).toEqual([
			'src/lib/server/auth/send-auth-email.ts',
			'src/lib/server/notifications/channels/email.ts',
		]);

		for (const to of [newPlaceholderAddress(), newPlaceholderAddress().toUpperCase()]) {
			await expect(sendAuthEmail({ to, subject: 's', html: 'h' })).rejects.toThrow();
			expect(await new EmailChannel().send({ to, subject: 's', body: 'b' })).toMatchObject({ success: false });
		}
		expect(outgoing.attempts).toEqual([]);
	});
});
