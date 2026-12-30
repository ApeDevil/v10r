import { and, eq } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { account, user } from '#lib/server/db/schema/auth/_better-auth.ts';
import { isPlaceholderAddress } from '#lib/server/db/user/placeholder-address.ts';
import { makeUser } from '#lib/server/test/fixtures.ts';
import { AuthBrowser } from './auth-browser.fixtures';
import { SyntheticDiscord, SyntheticTelegram, TELEGRAM_TEST_CLIENT_ID } from './messenger-sign-in.fixtures';
import { newSoftwareAuthenticator } from './software-authenticator.fixtures';

const ORIGIN = 'https://www.v10r.test';
process.env.BETTER_AUTH_URL = ORIGIN;
process.env.GITHUB_CLIENT_ID ||= 'test';
process.env.GITHUB_CLIENT_SECRET ||= 'test';
process.env.GOOGLE_CLIENT_ID ||= 'test';
process.env.GOOGLE_CLIENT_SECRET ||= 'test';
process.env.DISCORD_CLIENT_ID = 'discord-client';
process.env.DISCORD_CLIENT_SECRET = 'discord-test';
process.env.TELEGRAM_CLIENT_ID = TELEGRAM_TEST_CLIENT_ID;
process.env.TELEGRAM_CLIENT_SECRET = 'telegram-test';

vi.mock('#lib/server/db/index.ts', async () => {
	const { createTestDb } = await import('#lib/server/test/db.ts');
	return { db: (await createTestDb()).db };
});
vi.mock('#lib/server/cache/index.ts', () => ({ redis: null }));
vi.mock('$app/env', () => ({ dev: false, building: false, browser: false }));
const mail = vi.hoisted(() => ({ codes: [] as string[] }));
vi.mock('./send-auth-email', () => ({
	sendAuthEmail: vi.fn(async () => {}),
	otpTemplate: (code: string) => mail.codes.push(code),
	magicLinkTemplate: (url: string) => url,
}));
vi.mock('#lib/server/notifications/index.ts', () => ({ sendNotification: async () => {} }));

const telegram = await SyntheticTelegram.open();
const discord = new SyntheticDiscord();
vi.stubGlobal(
	'fetch',
	vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
		const request = new Request(input, init);
		const url = new URL(request.url);
		const answer = discord.answer(url) ?? (await telegram.answer(url, request));
		if (!answer) throw new Error(`unexpected request to ${url}`);
		return answer;
	}),
);
afterAll(() => {
	vi.unstubAllGlobals();
});

const { auth, offeredSignInProviders } = await import('./index');
const { db } = await import('#lib/server/db/index.ts');

type Messenger = 'discord' | 'telegram';
const openBrowser = () => new AuthBrowser(auth.handler, ORIGIN, mail.codes);

async function askConsent(browser: AuthBrowser, provider: Messenger, path = '/sign-in/social', more = {}) {
	const response = await browser.post(path, {
		provider,
		callbackURL: '/account',
		newUserCallbackURL: '/auth/keep-access',
		...more,
	});
	expect(response.status).toBe(200);
	return new URL(((await response.json()) as { url: string }).url).searchParams;
}
const comeBack = (browser: AuthBrowser, provider: Messenger, answer: Record<string, string>) =>
	browser.get(`/callback/${provider}?${new URLSearchParams(answer)}`);
async function signInWith(provider: Messenger, browser = openBrowser(), path = '/sign-in/social') {
	const consent = await askConsent(browser, provider, path);
	return comeBack(browser, provider, { code: 'provider-code', state: consent.get('state') as string });
}

const signsIn = (response: Response) => response.headers.getSetCookie().some((c) => /session_token=[^;]+/.test(c));
const destination = (response: Response) => response.headers.get('location')?.replace(ORIGIN, '');
const holdersOf = (provider: Messenger, accountId: string) =>
	db
		.select({ user })
		.from(account)
		.innerJoin(user, eq(user.id, account.userId))
		.where(and(eq(account.providerId, provider), eq(account.accountId, accountId)));

let person = 1000;
beforeEach(() => {
	person += 1;
	discord.person = telegram.person = { id: String(person), name: 'Maki' };
	discord.address = {};
	telegram.claims = {};
	telegram.signedByStranger = false;
	telegram.header = { alg: 'RS256', kid: 'telegram-1' };
	telegram.tokenRequests.length = 0;
});

describe.each(['discord', 'telegram'] as const)('signing in with %s', (provider) => {
	it('is offered with its credentials', () => {
		expect(offeredSignInProviders).toContain(provider);
	});

	it('opens an account, and the same account on return', async () => {
		const first = await signInWith(provider);
		expect(signsIn(first)).toBe(true);
		expect(destination(first)).toBe('/auth/keep-access');

		const back = await signInWith(provider);
		expect(signsIn(back)).toBe(true);
		expect(destination(back)).toBe('/account');
		expect(await holdersOf(provider, String(person))).toHaveLength(1);
	});

	it('gives a person without an address an unverified placeholder and keeps no picture', async () => {
		await signInWith(provider);
		const [{ user: opened }] = await holdersOf(provider, String(person));
		expect(isPlaceholderAddress(opened.email)).toBe(true);
		expect(opened).toMatchObject({ emailVerified: false, image: null, name: 'Maki' });
	});

	it('opens nothing when the person refuses consent', async () => {
		const browser = openBrowser();
		const consent = await askConsent(browser, provider);
		const refused = await comeBack(browser, provider, {
			error: 'access_denied',
			state: consent.get('state') as string,
		});
		expect(signsIn(refused)).toBe(false);
		expect(destination(refused)).toBe('/auth/recovery?error=access_denied');
		expect(await holdersOf(provider, String(person))).toEqual([]);
	});

	it('refuses an answer that is replayed, made up or brought by another browser', async () => {
		const browser = openBrowser();
		const answer = { code: 'provider-code', state: (await askConsent(browser, provider)).get('state') as string };
		expect(signsIn(await comeBack(openBrowser(), provider, answer))).toBe(false);
		expect(signsIn(await comeBack(browser, provider, { ...answer, state: 'made-up' }))).toBe(false);

		const honest = openBrowser();
		const own = { code: 'provider-code', state: (await askConsent(honest, provider)).get('state') as string };
		expect(signsIn(await comeBack(honest, provider, own))).toBe(true);
		expect(signsIn(await comeBack(honest, provider, own))).toBe(false);
	});

	it('refuses a banned account', async () => {
		await signInWith(provider);
		const [{ user: banned }] = await holdersOf(provider, String(person));
		await db.update(user).set({ banned: true }).where(eq(user.id, banned.id));
		const refused = await signInWith(provider);
		expect(signsIn(refused)).toBe(false);
		expect(destination(refused)).toMatch(/^\/auth\/recovery\?error=ACCOUNT_BANNED/);
	});

	it('joins an existing account only through linking from inside it', async () => {
		const browser = openBrowser();
		const userId = await browser.signIn(`${crypto.randomUUID()}@example.test`);
		expect(destination(await signInWith(provider, browser, '/link-social'))).toBe('/account');
		expect(await holdersOf(provider, String(person))).toMatchObject([{ user: { id: userId } }]);
	});

	it('does not take a person for somebody with the same name', async () => {
		await db.insert(user).values(makeUser({ id: `named-${provider}-${person}`, name: 'Maki' }));
		await signInWith(provider);
		const [{ user: opened }] = await holdersOf(provider, String(person));
		expect(opened.id).not.toBe(`named-${provider}-${person}`);
	});

	it('shows the name, never the placeholder, in the passkey picker and the authenticator app', async () => {
		const browser = openBrowser();
		await signInWith(provider, browser);
		const options = await (await browser.get('/passkey/generate-register-options')).text();
		expect(JSON.parse(options).user).toMatchObject({ name: 'Maki', displayName: 'Maki' });
		expect((await browser.addPasskey(newSoftwareAuthenticator())).status).toBe(200);
		const enrolment = await (await browser.post('/two-factor/enable', { method: 'totp' })).text();
		expect(JSON.parse(enrolment).totpURI).toMatch(/^otpauth:\/\/totp\/[^/?]+:Maki\?/);
		expect(options + enrolment).not.toContain('no-address');
	});
});

describe('the address Discord gives', () => {
	it('is used when Discord has verified it', async () => {
		const email = `discord-${person}@example.test`;
		discord.address = { email, verified: true };
		await signInWith('discord');
		expect(await holdersOf('discord', String(person))).toMatchObject([{ user: { email, emailVerified: true } }]);
	});

	it.each([{ verified: false }, {}])('is dropped when Discord has not verified it (%o)', async (standing) => {
		const email = `discord-${person}@example.test`;
		await db.insert(user).values(makeUser({ id: `owner-${person}`, email, emailVerified: true }));
		discord.address = { email, ...standing };
		expect(signsIn(await signInWith('discord'))).toBe(true);
		const [{ user: opened }] = await holdersOf('discord', String(person));
		expect(opened.id).not.toBe(`owner-${person}`);
		expect(isPlaceholderAddress(opened.email)).toBe(true);
	});

	it('does not open the account that already has it', async () => {
		const email = `discord-${person}@example.test`;
		await db.insert(user).values(makeUser({ id: `owner-${person}`, email, emailVerified: true }));
		discord.address = { email, verified: true };
		const refused = await signInWith('discord');
		expect(signsIn(refused)).toBe(false);
		expect(destination(refused)).toBe('/auth/recovery?error=account_not_linked');
	});
});

describe("Telegram's answer", () => {
	it('leaves no token of Telegram behind', async () => {
		await signInWith('telegram');
		const kept = await db
			.select()
			.from(account)
			.where(and(eq(account.providerId, 'telegram'), eq(account.accountId, String(person))));
		expect(kept).toMatchObject([{ accessToken: null, refreshToken: null, idToken: null }]);
	});

	it('is asked for with PKCE, a nonce and no permission for the bot to write, whatever the caller requests', async () => {
		const browser = openBrowser();
		const consent = await askConsent(browser, 'telegram', '/sign-in/social', {
			scopes: ['telegram:bot_access', 'phone'],
		});
		expect(consent.get('scope')).toBe('openid profile');
		expect(consent.get('code_challenge_method')).toBe('S256');
		expect(consent.get('nonce')).toBeTruthy();
		expect(consent.get('redirect_uri')).toBe(`${ORIGIN}/api/auth/callback/telegram`);

		await comeBack(browser, 'telegram', { code: 'provider-code', state: consent.get('state') as string });
		const [exchange] = telegram.tokenRequests;
		expect(exchange.authorization).toBe(
			`Basic ${Buffer.from(`${TELEGRAM_TEST_CLIENT_ID}:telegram-test`).toString('base64')}`,
		);
		expect(exchange.body.get('code_verifier')).toBeTruthy();
		expect(exchange.body.has('client_secret')).toBe(false);
	});

	const hourAgo = Math.floor(Date.now() / 1000) - 3600;
	it.each([
		['signed by somebody else', { signedByStranger: true }],
		['unsigned', { header: { alg: 'none' } }],
		['signed with a shared secret', { header: { alg: 'HS256', kid: 'telegram-1' } }],
		['issued by another service', { claims: { iss: 'https://elsewhere.test' } }],
		['issued for another application', { claims: { aud: '7000000002' } }],
		['expired', { claims: { iat: hourAgo - 3600, exp: hourAgo } }],
		['taken from another sign-in', { claims: { nonce: 'nonce-of-another-sign-in' } }],
		['about nobody', { claims: { sub: undefined } }],
	])('is refused when it is %s', async (_, forgery) => {
		Object.assign(telegram, forgery);
		const refused = await signInWith('telegram');
		expect(signsIn(refused)).toBe(false);
		expect(destination(refused)).toBe('/auth/recovery?error=unable_to_get_user_info');
		expect(await holdersOf('telegram', String(person))).toEqual([]);
	});

	it('is accepted with the nonce of this sign-in', async () => {
		const browser = openBrowser();
		const consent = await askConsent(browser, 'telegram');
		telegram.claims = { nonce: consent.get('nonce') };
		expect(
			signsIn(await comeBack(browser, 'telegram', { code: 'provider-code', state: consent.get('state') as string })),
		).toBe(true);
	});

	it('cannot be handed in by the browser itself', async () => {
		const response = await openBrowser().post('/sign-in/social', {
			provider: 'telegram',
			callbackURL: '/account',
			idToken: { token: 'e30.e30.e30' },
		});
		expect(response.ok).toBe(false);
		expect(signsIn(response)).toBe(false);
	});
});

describe('a placeholder address', () => {
	it('cannot be used to sign in, and no code is made for it', async () => {
		await signInWith('telegram');
		const [{ user: opened }] = await holdersOf('telegram', String(person));
		const made = mail.codes.length;
		const { email } = opened;
		for (const refused of [
			await openBrowser().post('/email-otp/send-verification-otp', { email, type: 'sign-in' }),
			await openBrowser().post('/sign-in/magic-link', { email, callbackURL: '/account' }),
			await openBrowser().post('/sign-in/email-otp', { email, otp: '123456' }),
		]) {
			expect(refused.status).toBe(400);
			expect(((await refused.json()) as { code: string }).code).toBe('INVALID_EMAIL');
		}
		expect(mail.codes).toHaveLength(made);
	});
});
