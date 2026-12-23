import { createHash, randomBytes } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';

const ORIGIN = 'http://localhost:5173';
process.env.BETTER_AUTH_URL = ORIGIN;
process.env.GITHUB_CLIENT_ID ||= 'test';
process.env.GITHUB_CLIENT_SECRET ||= 'test';
process.env.GOOGLE_CLIENT_ID ||= 'test';
process.env.GOOGLE_CLIENT_SECRET ||= 'test';
delete process.env.MCP_PATTERNS_SURFACE;
process.env.OAUTH_ISSUANCE_CONTROLS = 'on';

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
const site = vi.hoisted(() => ({
	ledger: null as null | import('./oauth-issuance-controls.fixtures.ts').MemoryOAuthIssuanceLedger,
	storeDown: false,
}));
vi.mock('./oauth-issuance-controls', async (importOriginal) => {
	const original = await importOriginal<typeof import('./oauth-issuance-controls.ts')>();
	const { memoryOAuthIssuanceLedger } = await import('./oauth-issuance-controls.fixtures.ts');
	const ledger = memoryOAuthIssuanceLedger();
	site.ledger = ledger;
	return {
		...original,
		siteOAuthIssuanceControls: (setting: string | undefined, addressKey: string) =>
			original.createOAuthIssuanceControls({
				enabled: original.oauthIssuanceControlsEnabled(setting),
				limits: {
					issuedPerDay: { registration: 3, authorization: 2 },
					attemptsPerAddressPerHour: 8,
					concurrentAdmissions: 4,
				},
				ledger: {
					take: (take) => (site.storeDown ? Promise.reject(new Error('store down')) : ledger.take(take)),
					settle: (settle) => ledger.settle(settle),
				},
				addressKey,
			}),
	};
});

const { auth } = await import('./index');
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

const registration = (redirectUris: string[] = [REDIRECT]) =>
	JSON.stringify({
		client_name: 'Example',
		redirect_uris: redirectUris,
		token_endpoint_auth_method: 'none',
		grant_types: ['authorization_code', 'refresh_token'],
		response_types: ['code'],
	});

const register = (address?: string, redirectUris?: string[]) =>
	authApi('/oauth2/register', {
		method: 'POST',
		headers: { 'content-type': 'application/json', ...(address ? { 'x-client-ip': address } : {}) },
		body: registration(redirectUris),
	});

const issuedToday = (issuance: 'registration' | 'authorization') =>
	site.ledger?.issued(`oauth-issuance:issued:${issuance}:${Math.floor(Date.now() / 86_400_000) * 86_400_000}`) ?? 0;

async function registered(address?: string): Promise<string> {
	const response = await register(address);
	expect(response.status).toBe(201);
	return ((await response.json()) as { client_id: string }).client_id;
}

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

describe('OAuth issuance controls, on, in the real authorization server', () => {
	let alice: string;
	const clients: string[] = [];
	let earlier: { clientId: string; refreshToken: string };

	it('throttles one address past its attempts without drawing from the daily count', async () => {
		for (let i = 0; i < 8; i++) expect((await register('198.51.100.7', ['not a url'])).status).toBe(400);
		const throttled = await register('198.51.100.7');
		expect(throttled.status).toBe(429);
		expect(Number(throttled.headers.get('retry-after'))).toBeGreaterThan(0);
		expect(await throttled.json()).toMatchObject({ code: 'OAUTH_ISSUANCE_BUSY' });
		expect(issuedToday('registration')).toBe(0);

		clients.push(await registered('198.51.100.8'));
		expect(issuedToday('registration')).toBe(1);
	});

	it('invalid registrations do not drain the count; past it, 429 with Retry-After and no client', async () => {
		for (let i = 0; i < 4; i++) expect((await register('203.0.113.1', [])).status).toBe(400);
		expect(issuedToday('registration')).toBe(1);
		clients.push(await registered('203.0.113.1'));
		clients.push(await registered('203.0.113.1'));
		expect(issuedToday('registration')).toBe(3);

		const refused = await register('203.0.113.2');
		expect(refused.status).toBe(429);
		expect(Number(refused.headers.get('retry-after'))).toBeGreaterThan(0);
		expect(await refused.json()).toMatchObject({ code: 'OAUTH_ISSUANCE_CAPPED' });
		expect(issuedToday('registration')).toBe(3);
	});

	it('a denial, a failed consent and a replayed consent are not counted; an accepted one is, until the cap', async () => {
		alice = await signIn('alice@example.com');
		const bob = await signIn('bob@example.com');

		const denied = await startAuthorization(bob, clients[1]);
		expect((await answerConsentPage(bob, denied.location, 'deny')).type).toBe('redirect');
		expect(issuedToday('authorization')).toBe(0);

		const tampered = await startAuthorization(bob, clients[1]);
		tampered.location.searchParams.set('sig', 'forged');
		expect(await answerConsentPage(bob, tampered.location, 'allow')).toMatchObject({ type: 'failure', status: 400 });
		expect(issuedToday('authorization')).toBe(0);

		const first = await startAuthorization(alice, clients[0]);
		expect(first.location.pathname).toBe('/auth/authorize');
		const allowed = await answerConsentPage(alice, first.location, 'allow');
		expect(allowed.type).toBe('redirect');
		expect(issuedToday('authorization')).toBe(1);
		const code = new URL(allowed.location as string).searchParams.get('code') as string;
		earlier = { clientId: clients[0], refreshToken: (await exchange(clients[0], code, first.verifier)).refresh_token };

		const replayed = await answerConsentPage(alice, first.location, 'allow');
		expect(replayed.type).toBe('redirect');
		expect(issuedToday('authorization')).toBe(1);

		const second = await startAuthorization(bob, clients[1]);
		expect((await answerConsentPage(bob, second.location, 'allow')).type).toBe('redirect');
		expect(issuedToday('authorization')).toBe(2);

		const carol = await signIn('carol@example.com');
		const third = await startAuthorization(carol, clients[2]);
		const refused = await answerConsentPage(carol, third.location, 'allow');
		expect(refused).toMatchObject({ type: 'failure', status: 429, data: { capped: true } });
		expect(issuedToday('authorization')).toBe(2);
	});

	it('with both counts used up, sign-in, an earlier authorization, refresh and revocation still work', async () => {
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
		earlier.refreshToken = ((await refreshed.json()) as { refresh_token: string }).refresh_token;
	});

	it('when the shared store fails: new issuance is refused (503), while sign-in, refresh and revocation work', async () => {
		site.storeDown = true;
		try {
			const refused = await register('203.0.113.50');
			expect(refused.status).toBe(503);
			expect(await refused.json()).toMatchObject({ code: 'OAUTH_ISSUANCE_UNAVAILABLE' });

			const erin = await signIn('erin@example.com');
			const pending = await startAuthorization(erin, clients[1]);
			expect(await answerConsentPage(erin, pending.location, 'allow')).toMatchObject({
				type: 'failure',
				status: 503,
				data: { busy: true },
			});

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
		} finally {
			site.storeDown = false;
		}
	});

	it('leaves no lease held once every request has settled', () => {
		const now = Date.now();
		expect(site.ledger?.held('oauth-issuance:leases:registration', now)).toBe(0);
		expect(site.ledger?.held('oauth-issuance:leases:authorization', now)).toBe(0);
	});
});
