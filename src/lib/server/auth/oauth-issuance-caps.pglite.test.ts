import { createHash, randomBytes } from 'node:crypto';
import { beforeAll, describe, expect, it, vi } from 'vitest';

const ORIGIN = 'http://localhost:5173';
process.env.BETTER_AUTH_URL = ORIGIN;
process.env.GITHUB_CLIENT_ID ||= 'test';
process.env.GITHUB_CLIENT_SECRET ||= 'test';
process.env.GOOGLE_CLIENT_ID ||= 'test';
process.env.GOOGLE_CLIENT_SECRET ||= 'test';
delete process.env.MCP_PATTERNS_SURFACE;

vi.mock('#lib/server/db/index.ts', async () => {
	const { createTestDb } = await import('#lib/server/test/db.ts');
	return { db: (await createTestDb()).db };
});
const mail = vi.hoisted(() => ({ otps: [] as string[] }));
vi.mock('./send-auth-email', () => ({
	sendAuthEmail: vi.fn(async ({ html }: { html: string }) => {
		mail.otps.push(html);
	}),
	otpTemplate: (otp: string) => otp,
	magicLinkTemplate: (url: string) => url,
	factorChangeTemplate: (label: string) => label,
}));
vi.mock('#lib/server/cache/index.ts', () => ({ redis: null }));
vi.mock('./oauth-issuance-caps', async (importOriginal) => {
	const original = await importOriginal<typeof import('./oauth-issuance-caps.ts')>();
	return {
		...original,
		siteOAuthIssuanceRefusal: original.createOAuthIssuanceCaps(original.memoryDailyCounter(), {
			registrationsPerDay: 3,
			newAuthorizationsPerDay: 2,
		}),
	};
});

const { auth } = await import('./index');
const { createOAuthIssuanceCaps, memoryDailyCounter, oauthIssuanceOf, sharedDailyCounter } = await import(
	'./oauth-issuance-caps.ts'
);
const { MCP_3D_SERVICE, resourceIdentifier } = await import('./protected-mcp-services');
const authorizationPage = await import('../../../routes/[[locale=locale]]/auth/authorize/+page.server');

interface KitActionResult {
	type: 'success' | 'failure' | 'redirect' | 'error';
	status?: number;
	location?: string;
	data?: unknown;
}
const KIT_ACTIONS = '../../../../node_modules/@sveltejs/kit/src/runtime/server/page/actions.js';
const kitActions = (await import(/* @vite-ignore */ KIT_ACTIONS)) as {
	handle_action_request(event: unknown, state: unknown, server: unknown): Promise<KitActionResult>;
};
const KIT_TRANSPORT = '../../../../node_modules/@sveltejs/kit/src/runtime/app/internal/transport.js';
((await import(/* @vite-ignore */ KIT_TRANSPORT)) as { init_transport(transport: object): void }).init_transport({});

const RESOURCE = resourceIdentifier(MCP_3D_SERVICE, ORIGIN);
const REDIRECT = 'http://127.0.0.1:33418/callback';

const authApi = (path: string, init: RequestInit = {}) => auth.handler(new Request(`${ORIGIN}/api/auth${path}`, init));
const form = (body: Record<string, string>): RequestInit => ({
	method: 'POST',
	headers: { 'content-type': 'application/x-www-form-urlencoded' },
	body: new URLSearchParams(body).toString(),
});

function pkce() {
	const verifier = randomBytes(32).toString('base64url');
	return { verifier, challenge: createHash('sha256').update(verifier).digest('base64url') };
}

async function signIn(email: string): Promise<string> {
	mail.otps.length = 0;
	const json = { 'content-type': 'application/json', origin: ORIGIN };
	await authApi('/email-otp/send-verification-otp', {
		method: 'POST',
		headers: json,
		body: JSON.stringify({ email, type: 'sign-in' }),
	});
	const response = await authApi('/sign-in/email-otp', {
		method: 'POST',
		headers: json,
		body: JSON.stringify({ email, otp: mail.otps[0] }),
	});
	expect(response.status).toBe(200);
	return response.headers
		.getSetCookie()
		.map((c) => c.split(';')[0])
		.join('; ');
}

const register = () =>
	authApi('/oauth2/register', {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({
			client_name: 'Example',
			redirect_uris: [REDIRECT],
			token_endpoint_auth_method: 'none',
			grant_types: ['authorization_code', 'refresh_token'],
			response_types: ['code'],
		}),
	});

async function startAuthorization(cookie: string, clientId: string) {
	const { verifier, challenge } = pkce();
	const params = new URLSearchParams({
		response_type: 'code',
		client_id: clientId,
		redirect_uri: REDIRECT,
		code_challenge: challenge,
		code_challenge_method: 'S256',
		scope: 'mcp:3d:use offline_access',
		state: 'state-1',
		resource: RESOURCE,
	});
	const start = await authApi(`/oauth2/authorize?${params}`, { headers: { cookie } });
	return { verifier, location: new URL(start.headers.get('location') as string, ORIGIN) };
}

async function answerConsentPage(cookie: string, page: URL, decision: 'allow' | 'deny') {
	const session = await auth.api.getSession({ headers: new Headers({ cookie }) });
	const request = new Request(new URL(`${page.pathname}${page.search}`, ORIGIN), {
		method: 'POST',
		headers: { cookie, 'content-type': 'application/x-www-form-urlencoded', origin: ORIGIN },
		body: new URLSearchParams({ oauth_query: page.search.slice(1), decision }).toString(),
	});
	return kitActions.handle_action_request(
		{
			request,
			url: new URL(request.url),
			params: {},
			route: { id: '/[[locale=locale]]/auth/authorize' },
			locals: { user: session?.user ?? null } as App.Locals,
			cookies: { get: () => undefined, getAll: () => [], set() {}, delete() {}, serialize: () => '' },
			fetch,
			getClientAddress: () => '127.0.0.1',
			platform: undefined,
			setHeaders() {},
			isDataRequest: false,
			isSubRequest: false,
			isRemoteRequest: false,
			tracing: { enabled: false, root: undefined, current: undefined },
		},
		{},
		authorizationPage,
	);
}

async function exchange(clientId: string, code: string, verifier: string) {
	const response = await authApi(
		'/oauth2/token',
		form({
			grant_type: 'authorization_code',
			code,
			redirect_uri: REDIRECT,
			client_id: clientId,
			code_verifier: verifier,
			resource: RESOURCE,
		}),
	);
	expect(response.status).toBe(200);
	return (await response.json()) as { access_token: string; refresh_token: string };
}

describe('which requests are new issuances', () => {
	it('counts registrations and accepted consents, never sign-in, token, refresh, revocation or a denial', () => {
		expect(oauthIssuanceOf('/oauth2/register', {})).toBe('registration');
		expect(oauthIssuanceOf('/oauth2/create-client', {})).toBe('registration');
		expect(oauthIssuanceOf('/oauth2/consent', { accept: true })).toBe('authorization');
		expect(oauthIssuanceOf('/oauth2/consent', { accept: false })).toBeNull();
		for (const path of [
			'/oauth2/authorize',
			'/oauth2/token',
			'/oauth2/revoke',
			'/sign-in/email-otp',
			'/email-otp/send-verification-otp',
			'/sign-out',
		]) {
			expect(oauthIssuanceOf(path, { accept: true })).toBeNull();
		}
	});
});

describe('the daily window', () => {
	it('refuses past the cap until the next UTC day, then admits again', async () => {
		let at = Date.UTC(2026, 11, 21, 23, 59, 0);
		const now = () => at;
		const caps = createOAuthIssuanceCaps(
			memoryDailyCounter(now),
			{ registrationsPerDay: 1, newAuthorizationsPerDay: 1 },
			now,
		);
		expect(await caps('/oauth2/register', {})).toBeNull();
		expect(await caps('/oauth2/register', {})).toEqual({ issuance: 'registration', retryAfterSeconds: 60 });
		expect(await caps('/oauth2/consent', { accept: true })).toBeNull();
		at += 60_000;
		expect(await caps('/oauth2/register', {})).toBeNull();
	});

	it('counts in process memory when the shared store fails', async () => {
		const failing = {
			incr: vi.fn(async () => Promise.reject(new Error('quota exceeded'))),
			pexpire: vi.fn(),
		};
		const caps = createOAuthIssuanceCaps(sharedDailyCounter(failing), {
			registrationsPerDay: 1,
			newAuthorizationsPerDay: 1,
		});
		expect(await caps('/oauth2/register', {})).toBeNull();
		expect(await caps('/oauth2/register', {})).toMatchObject({ issuance: 'registration' });
		expect(failing.incr).toHaveBeenCalledTimes(2);
	});

	it('sets the expiry once, on the first count of a day', async () => {
		const counts = new Map<string, number>();
		const store = {
			incr: vi.fn(async (key: string) => {
				counts.set(key, (counts.get(key) ?? 0) + 1);
				return counts.get(key) as number;
			}),
			pexpire: vi.fn(async () => 1),
		};
		const caps = createOAuthIssuanceCaps(sharedDailyCounter(store), {
			registrationsPerDay: 5,
			newAuthorizationsPerDay: 5,
		});
		await caps('/oauth2/register', {});
		await caps('/oauth2/register', {});
		expect(store.pexpire).toHaveBeenCalledTimes(1);
	});
});

describe('daily caps on new registrations and new authorizations', () => {
	let alice: string;
	let clients: string[];
	let earlier: { clientId: string; refreshToken: string };

	beforeAll(async () => {
		alice = await signIn('alice@example.com');
		clients = [];
		for (let i = 0; i < 3; i++) {
			const response = await register();
			expect(response.status).toBe(201);
			clients.push(((await response.json()) as { client_id: string }).client_id);
		}
		const first = await startAuthorization(alice, clients[0]);
		expect(first.location.pathname).toBe('/auth/authorize');
		const allowed = await answerConsentPage(alice, first.location, 'allow');
		expect(allowed.type).toBe('redirect');
		const code = new URL(allowed.location as string).searchParams.get('code') as string;
		earlier = { clientId: clients[0], refreshToken: (await exchange(clients[0], code, first.verifier)).refresh_token };
	});

	it('refuses a registration past the cap with 429 and Retry-After, and creates no client', async () => {
		const refused = await register();
		expect(refused.status).toBe(429);
		expect(Number(refused.headers.get('retry-after'))).toBeGreaterThan(0);
		expect(await refused.json()).toMatchObject({ code: 'OAUTH_ISSUANCE_CAPPED' });
	});

	it('a denial is not counted, and an accepted consent past the cap is refused on the page with its own message', async () => {
		const bob = await signIn('bob@example.com');
		const denied = await startAuthorization(bob, clients[1]);
		expect((await answerConsentPage(bob, denied.location, 'deny')).type).toBe('redirect');

		const second = await startAuthorization(bob, clients[1]);
		expect((await answerConsentPage(bob, second.location, 'allow')).type).toBe('redirect');

		const carol = await signIn('carol@example.com');
		const third = await startAuthorization(carol, clients[2]);
		const refused = await answerConsentPage(carol, third.location, 'allow');
		expect(refused).toMatchObject({ type: 'failure', status: 429, data: { capped: true } });
	});

	it('with both caps used up, sign-in, an earlier authorization, refresh and revocation still work', async () => {
		const dave = await signIn('dave@example.com');
		expect(dave).toContain('=');

		const again = await startAuthorization(alice, earlier.clientId);
		expect(again.location.pathname).not.toBe('/auth/authorize');
		const code = again.location.searchParams.get('code');
		expect(code).toBeTruthy();
		await exchange(earlier.clientId, code as string, again.verifier);

		const refreshed = await authApi(
			'/oauth2/token',
			form({
				grant_type: 'refresh_token',
				refresh_token: earlier.refreshToken,
				client_id: earlier.clientId,
				resource: RESOURCE,
			}),
		);
		expect(refreshed.status).toBe(200);
		const next = (await refreshed.json()) as { refresh_token: string };

		const revoked = await authApi(
			'/oauth2/revoke',
			form({ token: next.refresh_token, token_type_hint: 'refresh_token', client_id: earlier.clientId }),
		);
		expect(revoked.status).toBe(200);
	});
});
