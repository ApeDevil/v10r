import { eq } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { account, user } from '#lib/server/db/schema/auth/_better-auth.ts';
import { makeUser } from '#lib/server/test/fixtures.ts';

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

const PROVIDER_TOKEN = 'gho_provider-access-token';
const github = { id: 1, email: '', emailVerified: true };
vi.stubGlobal(
	'fetch',
	vi.fn(async (input: string | URL | Request) => {
		const url = new URL(input instanceof Request ? input.url : input);
		if (url.pathname === '/login/oauth/access_token') {
			return Response.json({ access_token: PROVIDER_TOKEN, token_type: 'bearer', scope: 'user:email' });
		}
		if (url.pathname === '/user')
			return Response.json({ id: github.id, login: 'maki', name: 'Maki', email: github.email });
		if (url.pathname === '/user/emails') {
			return Response.json([{ email: github.email, primary: true, verified: github.emailVerified }]);
		}
		throw new Error(`unexpected request to ${url}`);
	}),
);
afterAll(() => {
	vi.unstubAllGlobals();
});

const { auth } = await import('./index');
const { db } = await import('#lib/server/db/index.ts');
const BETTER_AUTH_CHECKS_ORIGINS_OUTSIDE_TESTS = { skipOriginCheck: false };
Object.assign(await auth.$context, BETTER_AUTH_CHECKS_ORIGINS_OUTSIDE_TESTS);

const cookiesOf = (response: Response) =>
	response.headers
		.getSetCookie()
		.map((cookie) => cookie.split(';')[0])
		.join('; ');
const signsIn = (response: Response) => /session_token=[^;]+/.test(cookiesOf(response));

async function start(provider: 'github' | 'google' = 'github', callbackURL = '/account') {
	const response = await auth.handler(
		new Request(`${ORIGIN}/api/auth/sign-in/social`, {
			method: 'POST',
			headers: { 'content-type': 'application/json', origin: ORIGIN },
			body: JSON.stringify({ provider, callbackURL }),
		}),
	);
	const body = (await response.json()) as { url?: string };
	return { response, cookie: cookiesOf(response), consent: body.url ? new URL(body.url) : null };
}
const comeBack = (state: string, cookie: string) =>
	auth.handler(
		new Request(`${ORIGIN}/api/auth/callback/github?code=provider-code&state=${encodeURIComponent(state)}`, {
			headers: cookie ? { cookie } : {},
		}),
	);
async function signInWithGitHub() {
	const { consent, cookie } = await start();
	return comeBack(consent?.searchParams.get('state') as string, cookie);
}
const accountsOf = async (email: string) =>
	db.select({ account }).from(account).innerJoin(user, eq(user.id, account.userId)).where(eq(user.email, email));

beforeEach(() => {
	github.id += 1;
	github.email = `maki-${github.id}@example.test`;
	github.emailVerified = true;
});

describe('signing in with a provider', () => {
	it.each([
		'github',
		'google',
	] as const)('sends the browser to %s with a state and only identity scopes', async (provider) => {
		const { consent } = await start(provider);
		expect(consent?.searchParams.get('state')).toBeTruthy();
		expect(consent?.searchParams.get('redirect_uri')).toBe(`${ORIGIN}/api/auth/callback/${provider}`);
		for (const scope of (consent?.searchParams.get('scope') ?? '').split(' ')) {
			expect(['read:user', 'user:email', 'openid', 'email', 'profile']).toContain(scope);
		}
	});

	it('signs in on the callback and keeps the provider token encrypted', async () => {
		const response = await signInWithGitHub();
		expect(signsIn(response)).toBe(true);
		expect(response.headers.get('location')).toMatch(/\/account$/);
		const [stored] = await accountsOf(github.email);
		expect(stored.account.accessToken).toBeTruthy();
		expect(stored.account.accessToken).not.toContain(PROVIDER_TOKEN);
	});

	it('refuses a callback from another browser, with a made-up state, or replayed', async () => {
		const { consent, cookie } = await start();
		const state = consent?.searchParams.get('state') as string;
		expect(signsIn(await comeBack(state, ''))).toBe(false);
		expect(signsIn(await comeBack('made-up', cookie))).toBe(false);

		const second = await start();
		const secondState = second.consent?.searchParams.get('state') as string;
		expect(signsIn(await comeBack(secondState, second.cookie))).toBe(true);
		expect(signsIn(await comeBack(secondState, second.cookie))).toBe(false);
	});

	it('refuses to return to another site', async () => {
		const { response } = await start('github', 'https://elsewhere.test/account');
		expect(response.status).toBe(403);
	});
});

describe('an address that already has an account', () => {
	it('is not taken over by a provider that did not verify it', async () => {
		await db.insert(user).values(makeUser({ id: `user-${github.id}`, email: github.email, emailVerified: true }));
		github.emailVerified = false;
		expect(signsIn(await signInWithGitHub())).toBe(false);
		expect(await accountsOf(github.email)).toEqual([]);
	});

	it('is linked when both sides verified it', async () => {
		await db.insert(user).values(makeUser({ id: `user-${github.id}`, email: github.email, emailVerified: true }));
		expect(signsIn(await signInWithGitHub())).toBe(true);
		const [linked] = await accountsOf(github.email);
		expect(linked.account).toMatchObject({ userId: `user-${github.id}`, providerId: 'github' });
	});
});
