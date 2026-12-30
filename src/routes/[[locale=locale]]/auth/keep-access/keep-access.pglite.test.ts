import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthBrowser } from '#lib/server/auth/auth-browser.fixtures.ts';
import { SyntheticTelegram, TELEGRAM_TEST_CLIENT_ID } from '#lib/server/auth/messenger-sign-in.fixtures.ts';
import { newSoftwareAuthenticator } from '#lib/server/auth/software-authenticator.fixtures.ts';

const ORIGIN = 'https://www.v10r.test';
process.env.BETTER_AUTH_URL = ORIGIN;
process.env.GITHUB_CLIENT_ID ||= 'test';
process.env.GITHUB_CLIENT_SECRET ||= 'test';
process.env.GOOGLE_CLIENT_ID ||= 'test';
process.env.GOOGLE_CLIENT_SECRET ||= 'test';
process.env.TELEGRAM_CLIENT_ID = TELEGRAM_TEST_CLIENT_ID;
process.env.TELEGRAM_CLIENT_SECRET = 'test';

vi.mock('#lib/server/db/index.ts', async () => {
	const { createTestDb } = await import('#lib/server/test/db.ts');
	return { db: (await createTestDb()).db };
});
vi.mock('#lib/server/cache/index.ts', () => ({ redis: null }));
vi.mock('$app/env', () => ({ dev: false, building: false, browser: false }));
const mail = vi.hoisted(() => ({ codes: [] as string[] }));
vi.mock('#lib/server/auth/send-auth-email.ts', () => ({
	sendAuthEmail: vi.fn(async () => {}),
	otpTemplate: (code: string) => mail.codes.push(code),
	magicLinkTemplate: (url: string) => url,
}));
vi.mock('#lib/server/notifications/index.ts', () => ({ sendNotification: async () => {} }));

const telegram = await SyntheticTelegram.open();
vi.stubGlobal('fetch', async (input: string | URL | Request, init?: RequestInit) => {
	const request = new Request(input, init);
	const answer = await telegram.answer(new URL(request.url), request);
	if (!answer) throw new Error(`unexpected request to ${request.url}`);
	return answer;
});
afterAll(() => {
	vi.unstubAllGlobals();
});

const { auth } = await import('#lib/server/auth/index.ts');
const { load } = await import('./+page.server.ts');
const { actions } = await import('../../account/security/+page.server.ts');

let person = 8000;
let browser: AuthBrowser;
beforeEach(() => {
	telegram.person = { id: String(++person), name: 'Maki' };
	browser = new AuthBrowser(auth.handler, ORIGIN, mail.codes);
});

async function signUpWithTelegram() {
	const started = await browser.post('/sign-in/social', { provider: 'telegram', callbackURL: '/account' });
	const state = new URL(((await started.json()) as { url: string }).url).searchParams.get('state') ?? '';
	await browser.get(`/callback/telegram?${new URLSearchParams({ code: 'code', state })}`);
}

const signedInAs = async () =>
	(await (await browser.get('/get-session?disableCookieCache=true')).json()) as {
		user: { id: string };
		session: { id: string };
	} | null;

async function opens(returnTo?: string) {
	const query = returnTo ? `?${new URLSearchParams({ returnTo })}` : '';
	try {
		return await load({
			locals: { ...(await signedInAs()), locale: 'en' },
			url: new URL(`${ORIGIN}/auth/keep-access${query}`),
			setHeaders: () => {},
		} as never);
	} catch (redirected) {
		return redirected;
	}
}

async function createsRecoveryCodes() {
	return actions.createRecoveryCodes({
		request: new Request(`${ORIGIN}/account/security`, { method: 'POST', headers: { origin: ORIGIN } }),
		locals: { ...(await signedInAs()), clientIp: '10.8.0.1' },
		getClientAddress: () => '10.8.0.1',
	} as never);
}

describe('right after signing up without an address', () => {
	it('the person is told what losing Telegram would mean, and never sees the placeholder', async () => {
		await signUpWithTelegram();
		const page = await opens('/blog');
		expect(page).toMatchObject({ secondWayIn: false, returnTo: '/blog', passkeysEnabled: true, hasPasskey: false });
		expect(page).toMatchObject({ copy: { body: expect.stringContaining('If you lose your Telegram account') } });
		expect(JSON.stringify(page)).not.toContain('no-address');
	});

	it('recovery codes made on this page are a second way in', async () => {
		await signUpWithTelegram();
		expect(await createsRecoveryCodes()).toMatchObject({ recoveryCodes: { length: 10 } });
		expect(await opens()).toMatchObject({ secondWayIn: true, recoveryCodesLeft: 10, returnTo: '/account/overview' });
		expect(await opens()).toMatchObject({ recoveryCodesCreatedOn: expect.stringMatching(/20\d\d/) });
	});

	it('a passkey is a second way in', async () => {
		await signUpWithTelegram();
		expect((await browser.addPasskey(newSoftwareAuthenticator())).status).toBe(200);
		expect(await opens()).toMatchObject({ secondWayIn: true, hasPasskey: true });
	});

	it.each(['https://elsewhere.test/', '//elsewhere.test'])('a way back to %s is not followed', async (returnTo) => {
		await signUpWithTelegram();
		expect(await opens(returnTo)).toMatchObject({ returnTo: '/account/overview' });
	});
});

describe('everybody else', () => {
	it('passes straight on with a real address', async () => {
		await browser.signIn(`${crypto.randomUUID()}@example.test`);
		expect(await opens('/blog')).toMatchObject({ status: 303, location: '/blog' });
	});

	it('is asked to sign in first', async () => {
		expect(await opens()).toMatchObject({ status: 303, location: '/auth/login' });
	});
});
