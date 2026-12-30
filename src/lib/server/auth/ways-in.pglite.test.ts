import { and, eq } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { adminAuditLog } from '#lib/server/db/schema/admin/index.ts';
import { account, passkey, user } from '#lib/server/db/schema/auth/index.ts';
import { AuthBrowser } from './auth-browser.fixtures';
import { STEPUP_TTL } from './config';
import { newSoftwareAuthenticator } from './software-authenticator.fixtures';

const ORIGIN = 'https://www.v10r.test';
process.env.BETTER_AUTH_URL = ORIGIN;
process.env.GITHUB_CLIENT_ID ||= 'test';
process.env.GITHUB_CLIENT_SECRET ||= 'test';
process.env.GOOGLE_CLIENT_ID ||= 'test';
process.env.GOOGLE_CLIENT_SECRET ||= 'test';

vi.mock('#lib/server/db/index.ts', async () => {
	const { createTestDb } = await import('#lib/server/test/db.ts');
	return { db: (await createTestDb()).db };
});
vi.mock('#lib/server/cache/index.ts', () => ({ redis: null }));
vi.mock('$app/env', () => ({ dev: false, building: false, browser: false }));
const mail = vi.hoisted(() => ({ codes: [] as string[], notices: [] as string[] }));
vi.mock('./send-auth-email', () => ({
	sendAuthEmail: vi.fn(async () => {}),
	otpTemplate: (code: string) => mail.codes.push(code),
	magicLinkTemplate: (url: string) => url,
}));
vi.mock('#lib/server/notifications/index.ts', () => ({
	sendNotification: async ({ messageKey }: { messageKey: string }) => {
		mail.notices.push(messageKey);
	},
}));

const github = { id: 5000, email: '' };
vi.stubGlobal(
	'fetch',
	vi.fn(async (input: string | URL | Request) => {
		const url = new URL(input instanceof Request ? input.url : input);
		if (url.pathname === '/login/oauth/access_token') {
			return Response.json({ access_token: 'gho_token', token_type: 'bearer', scope: 'user:email' });
		}
		if (url.pathname === '/user') return Response.json({ id: github.id, login: 'maki', name: 'Maki', email: null });
		if (url.pathname === '/user/emails') {
			return Response.json([{ email: github.email, primary: true, verified: true }]);
		}
		throw new Error(`unexpected request to ${url}`);
	}),
);
afterAll(() => {
	vi.unstubAllGlobals();
});

const { auth } = await import('./index');
const { db } = await import('#lib/server/db/index.ts');
const { removePasskey, unlinkProvider, wayInChangeStanding, waysBesidesEmail } = await import('./ways-in');

const openBrowser = () => new AuthBrowser(auth.handler, ORIGIN, mail.codes);

async function throughGithub(browser: AuthBrowser, path: '/sign-in/social' | '/link-social'): Promise<Response> {
	const started = await browser.post(path, { provider: 'github', callbackURL: '/account/security' });
	if (!started.ok) return started;
	const { url } = (await started.json()) as { url: string };
	const state = new URL(url).searchParams.get('state') ?? '';
	return browser.get(`/callback/github?code=provider-code&state=${encodeURIComponent(state)}`);
}

const refusalOf = async (response: Response) => ({
	status: response.status,
	code: ((await response.json()) as { code?: string }).code,
});
const linkedTo = (userId: string) => db.select().from(account).where(eq(account.userId, userId));
const passkeysOf = (userId: string) => db.select().from(passkey).where(eq(passkey.userId, userId));

async function whenTheSignInIsOld<T>(run: () => Promise<T>): Promise<T> {
	vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + STEPUP_TTL * 1000 + 1 });
	try {
		return await run();
	} finally {
		vi.useRealTimers();
	}
}

let email: string;
beforeEach(() => {
	email = `${crypto.randomUUID()}@example.test`;
	github.id += 1;
	github.email = `github-${github.id}@example.test`;
	mail.codes.length = 0;
	mail.notices.length = 0;
});

describe('adding a second passkey to an account without an authenticator app', () => {
	async function passkeyOnly() {
		const browser = openBrowser();
		const userId = await browser.signIn(email);
		const first = newSoftwareAuthenticator();
		expect((await browser.addPasskey(first)).status).toBe(200);
		return { userId, first };
	}

	it('works after a fresh passkey sign-in and is refused once that sign-in is old', async () => {
		const { userId, first } = await passkeyOnly();
		const browser = openBrowser();
		await browser.signInWithPasskey(first);
		expect((await browser.addPasskey(newSoftwareAuthenticator())).status).toBe(200);
		expect(await passkeysOf(userId)).toHaveLength(2);

		const refused = await whenTheSignInIsOld(() => browser.addPasskey(newSoftwareAuthenticator()));
		expect(await refusalOf(refused)).toEqual({ status: 403, code: 'FRESH_SIGN_IN_REQUIRED' });
		expect(await passkeysOf(userId)).toHaveLength(2);
	});

	it('works after a fresh provider sign-in', async () => {
		const browser = openBrowser();
		const userId = await browser.signIn(email);
		expect((await throughGithub(browser, '/link-social')).headers.get('location')).toMatch(/\/account\/security$/);
		const again = openBrowser();
		await throughGithub(again, '/sign-in/social');
		expect((await again.addPasskey(newSoftwareAuthenticator())).status).toBe(200);
		expect(await passkeysOf(userId)).toHaveLength(1);
	});

	it('is refused after an email sign-in, so a stolen inbox gains no lasting way in', async () => {
		await passkeyOnly();
		const intruder = openBrowser();
		await intruder.signIn(email);
		for (const refused of [
			await intruder.addPasskey(newSoftwareAuthenticator()),
			await intruder.post('/passkey/verify-registration', { response: {} }),
			await intruder.post('/two-factor/enable', { method: 'totp' }),
			await throughGithub(intruder, '/link-social'),
		]) {
			expect(await refusalOf(refused)).toEqual({ status: 403, code: 'FRESH_SIGN_IN_REQUIRED' });
		}
	});
});

describe('an account that has only email', () => {
	it('may add its first way in right after signing in, and not on an old session', async () => {
		const browser = openBrowser();
		await browser.signIn(email);
		const refused = await whenTheSignInIsOld(() => browser.addPasskey(newSoftwareAuthenticator()));
		expect(await refusalOf(refused)).toEqual({ status: 403, code: 'FRESH_SIGN_IN_REQUIRED' });
		expect((await browser.addPasskey(newSoftwareAuthenticator())).status).toBe(200);
	});

	it('cannot use an authenticator app enrolled on an old session as the missing proof', async () => {
		const browser = openBrowser();
		await browser.signIn(email);
		const refused = await whenTheSignInIsOld(() => browser.post('/two-factor/enable', { method: 'totp' }));
		expect(await refusalOf(refused)).toEqual({ status: 403, code: 'FRESH_SIGN_IN_REQUIRED' });
	});
});

describe('an account with an authenticator app', () => {
	it('keeps the stricter rule: a fresh passkey sign-in is not enough, the second factor is', async () => {
		const owner = openBrowser();
		const userId = await owner.signIn(email);
		const first = newSoftwareAuthenticator();
		await owner.addPasskey(first);
		const strong = openBrowser();
		await strong.signInWithPasskey(first);
		await strong.enrolTotp();

		const fresh = openBrowser();
		await fresh.signInWithPasskey(first);
		expect(await refusalOf(await fresh.addPasskey(newSoftwareAuthenticator()))).toEqual({
			status: 403,
			code: 'STEP_UP_REQUIRED',
		});
		expect((await strong.addPasskey(newSoftwareAuthenticator())).status).toBe(200);
		expect(await passkeysOf(userId)).toHaveLength(2);
	});
});

describe('linking a provider', () => {
	it('links from the signed-in account, also with another address, records it and tells the person', async () => {
		const browser = openBrowser();
		const userId = await browser.signIn(email);
		await throughGithub(browser, '/link-social');
		expect(await linkedTo(userId)).toMatchObject([{ providerId: 'github', accountId: String(github.id) }]);
		expect(mail.notices).toEqual(['notif_security_provider_linked']);
		const recorded = await db
			.select()
			.from(adminAuditLog)
			.where(and(eq(adminAuditLog.targetId, userId), eq(adminAuditLog.action, 'provider.linked')));
		expect(recorded).toMatchObject([{ detail: { provider: 'github' } }]);
	});

	it('is not announced when a provider sign-in opens a new account', async () => {
		await throughGithub(openBrowser(), '/sign-in/social');
		expect(mail.notices).toEqual([]);
	});

	it('never happens by signing in with the same address', async () => {
		const userId = await openBrowser().signIn(email);
		github.email = email;
		const stranger = openBrowser();
		const answer = await throughGithub(stranger, '/sign-in/social');
		expect(answer.headers.get('location')).toBe(`${ORIGIN}/auth/recovery?error=account_not_linked`);
		expect(await linkedTo(userId)).toEqual([]);
	});

	it('refuses a provider account that belongs to somebody else', async () => {
		await throughGithub(openBrowser(), '/sign-in/social');
		const browser = openBrowser();
		const userId = await browser.signIn(email);
		const answer = await throughGithub(browser, '/link-social');
		expect(answer.headers.get('location')).toContain('error=account_already_linked_to_different_user');
		expect(await linkedTo(userId)).toEqual([]);
	});
});

describe('the last way in', () => {
	async function holderOf(passkeys: number, providers: number) {
		const userId = await openBrowser().signIn(email);
		for (let n = 0; n < passkeys; n++) {
			await db.insert(passkey).values({
				id: `psk_${n}_${userId}`,
				userId,
				publicKey: 'public-key',
				credentialID: `credential-${n}-${userId}`,
				counter: 0,
				deviceType: 'singleDevice',
				backedUp: false,
			});
		}
		for (let n = 0; n < providers; n++) {
			await db
				.insert(account)
				.values({ id: `acc_${n}_${userId}`, accountId: `${n}-${userId}`, providerId: 'github', userId });
		}
		return userId;
	}

	it('cannot be removed, whether it is a passkey or a provider', async () => {
		const withPasskey = await holderOf(1, 0);
		expect(await removePasskey(withPasskey, `psk_0_${withPasskey}`)).toBe('last-way-in');
		expect(await passkeysOf(withPasskey)).toHaveLength(1);

		email = `${crypto.randomUUID()}@example.test`;
		const withProvider = await holderOf(0, 1);
		expect(await unlinkProvider(withProvider, `acc_0_${withProvider}`)).toBe('last-way-in');
		expect(await linkedTo(withProvider)).toHaveLength(1);
	});

	it('survives two removals at the same moment', async () => {
		const userId = await holderOf(1, 1);
		const outcomes = await Promise.all([
			removePasskey(userId, `psk_0_${userId}`),
			unlinkProvider(userId, `acc_0_${userId}`),
		]);
		expect(outcomes.sort()).toEqual(['last-way-in', 'removed']);
		expect((await passkeysOf(userId)).length + (await linkedTo(userId)).length).toBe(1);
	});

	it("leaves another person's ways in alone", async () => {
		const theirs = await holderOf(2, 0);
		email = `${crypto.randomUUID()}@example.test`;
		const mine = await holderOf(2, 0);
		expect(await removePasskey(mine, `psk_0_${theirs}`)).toBe('not-found');
		expect(await passkeysOf(theirs)).toHaveLength(2);
	});

	it('cannot be removed through the sign-in service either', async () => {
		const browser = openBrowser();
		const userId = await browser.signIn(email);
		await browser.addPasskey(newSoftwareAuthenticator());
		const [{ id }] = await passkeysOf(userId);
		expect((await browser.post('/passkey/delete-passkey', { id })).status).toBe(404);
		expect((await browser.post('/unlink-account', { accountId: 'any', providerId: 'github' })).status).toBe(404);
		expect(await passkeysOf(userId)).toHaveLength(1);
	});
});

describe('wayInChangeStanding', () => {
	it('reads the authenticator app from the account, not from the session', async () => {
		const browser = openBrowser();
		const userId = await browser.signIn(email);
		const { session } = (await (await browser.get('/get-session')).json()) as { session: { id: string } };
		expect(await wayInChangeStanding(userId, session.id)).toBe('allowed');
		await db.update(user).set({ twoFactorEnabled: true }).where(eq(user.id, userId));
		expect(await wayInChangeStanding(userId, session.id)).toBe('needs-second-factor');
	});
});

describe('waysBesidesEmail', () => {
	it('counts a set of recovery codes once', () => {
		expect(waysBesidesEmail({ passkeys: 0, providers: 0, recoveryCodesLeft: 0 })).toBe(0);
		expect(waysBesidesEmail({ passkeys: 1, providers: 1, recoveryCodesLeft: 7 })).toBe(3);
	});
});
