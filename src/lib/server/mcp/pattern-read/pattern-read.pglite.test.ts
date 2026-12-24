import { createHash, randomBytes } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { user } from '#lib/server/db/schema/auth/_better-auth.ts';

const ORIGIN = 'http://localhost:5173';
process.env.BETTER_AUTH_URL = ORIGIN;
process.env.GITHUB_CLIENT_ID ||= 'test';
process.env.GITHUB_CLIENT_SECRET ||= 'test';
process.env.GOOGLE_CLIENT_ID ||= 'test';
process.env.GOOGLE_CLIENT_SECRET ||= 'test';
process.env.MCP_PATTERNS_SURFACE = 'on';

vi.mock('#lib/server/cache/index.ts', () => ({ redis: null }));
vi.mock('#lib/server/db/index.ts', async () => {
	const { createTestDb } = await import('#lib/server/test/db.ts');
	return { db: (await createTestDb()).db };
});
const mail = vi.hoisted(() => ({ otps: [] as string[] }));
vi.mock('#lib/server/auth/send-auth-email.ts', () => ({
	sendAuthEmail: vi.fn(async ({ html }: { html: string }) => {
		mail.otps.push(html);
	}),
	otpTemplate: (otp: string) => otp,
	magicLinkTemplate: (url: string) => url,
	factorChangeTemplate: (label: string) => label,
}));

const liveness = vi.hoisted(() => ({ fail: false }));
vi.mock('#lib/server/auth/application-authorizations.ts', async (importOriginal) => {
	const original = await importOriginal<typeof import('#lib/server/auth/application-authorizations.ts')>();
	return {
		...original,
		checkApplicationAuthorization: async (query: Parameters<typeof original.checkApplicationAuthorization>[0]) => {
			if (liveness.fail) throw new Error('database unavailable');
			return original.checkApplicationAuthorization(query);
		},
	};
});

const { auth } = await import('#lib/server/auth/index.ts');
const { db } = await import('#lib/server/db/index.ts');
const { verifyResourceAccess } = await import('#lib/server/auth/resource-access.ts');
const { MCP_3D_SERVICE, PATTERN_READ_SERVICE, resourceIdentifier } = await import(
	'#lib/server/auth/protected-mcp-services.ts'
);
const { oauthClientResource } = await import('#lib/server/db/schema/auth/oauth-provider.ts');
const { listApplicationAuthorizations, revokeApplicationAuthorization } = await import(
	'#lib/server/auth/application-authorizations.ts'
);
const { verifyAdminMcpBearer } = await import('#lib/server/mcp/auth.ts');
const { MCP_CLIENT_HEADERS } = await import('#lib/server/mcp/mcp-post.ts');
const { memoryAllowanceLedger } = await import('#lib/server/http/allowance-ledger.ts');
const { createPatternReadEndpoint } = await import('./pattern-read.adapter.ts');
const { accountDayCounter, PATTERN_READ_ALLOWANCE } = await import('./pattern-read-allowance.ts');
const { POST: publicPost } = await import('../../../../routes/api/mcp/public/+server');
const patternsRoute = await import('../../../../routes/api/mcp/patterns/+server');
const patternsDiscovery = await import(
	'../../../../routes/.well-known/oauth-protected-resource/api/mcp/patterns/+server'
);
const authorizationPage = await import('../../../../routes/[[locale=locale]]/auth/authorize/+page.server');
const connectionsPage = await import('../../../../routes/[[locale=locale]]/account/connections/+page.server');
const { defaultAllowanceLedger } = await import('#lib/server/http/allowance-ledger.ts');

interface KitActionResult {
	type: 'success' | 'failure' | 'redirect' | 'error';
	location?: string;
}
const KIT_ACTIONS = '../../../../../node_modules/@sveltejs/kit/src/runtime/server/page/actions.js';
const kitActions = (await import(/* @vite-ignore */ KIT_ACTIONS)) as {
	handle_action_request(event: unknown, state: unknown, server: unknown): Promise<KitActionResult>;
};
const KIT_TRANSPORT = '../../../../../node_modules/@sveltejs/kit/src/runtime/app/internal/transport.js';
((await import(/* @vite-ignore */ KIT_TRANSPORT)) as { init_transport(transport: object): void }).init_transport({});

const PATTERNS = PATTERN_READ_SERVICE;
const RESOURCE = resourceIdentifier(PATTERNS, ORIGIN);
const RESOURCE_3D = resourceIdentifier(MCP_3D_SERVICE, ORIGIN);
const REDIRECT = 'http://127.0.0.1:33418/callback';
const ADMIN_SECRET = 'admin-secret-for-isolation-test-0123456789abcdef';

const authApi = (path: string, init: RequestInit = {}) => auth.handler(new Request(`${ORIGIN}/api/auth${path}`, init));
const form = (body: Record<string, string>): RequestInit => ({
	method: 'POST',
	headers: { 'content-type': 'application/x-www-form-urlencoded' },
	body: new URLSearchParams(body).toString(),
});
const rpc = (method: string, params: Record<string, unknown> = {}) => ({ jsonrpc: '2.0', id: 1, method, params });
const mcpRequest = (url: string, token?: string, body: unknown = rpc('tools/list')) =>
	new Request(url, {
		method: 'POST',
		headers: { ...MCP_CLIENT_HEADERS, ...(token ? { authorization: `Bearer ${token}` } : {}) },
		body: JSON.stringify(body),
	});

function pkce() {
	const verifier = randomBytes(32).toString('base64url');
	return { verifier, challenge: createHash('sha256').update(verifier).digest('base64url') };
}

async function signIn(email: string): Promise<{ cookie: string; userId: string }> {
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
	const cookie = response.headers
		.getSetCookie()
		.map((c) => c.split(';')[0])
		.join('; ');
	return { cookie, userId: ((await response.json()) as { user: { id: string } }).user.id };
}

async function allowOnConsentPage(cookie: string, consentPage: URL): Promise<URL> {
	const session = await auth.api.getSession({ headers: new Headers({ cookie }) });
	const request = new Request(new URL(`${consentPage.pathname}${consentPage.search}`, ORIGIN), {
		method: 'POST',
		headers: { cookie, 'content-type': 'application/x-www-form-urlencoded', origin: ORIGIN },
		body: new URLSearchParams({ oauth_query: consentPage.search.slice(1), decision: 'allow' }).toString(),
	});
	const event = {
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
	};
	const answer = await kitActions.handle_action_request(event, {}, authorizationPage);
	expect(answer.type).toBe('redirect');
	return new URL(answer.location as string);
}

interface Tokens {
	access_token: string;
	refresh_token: string;
	scope: string;
}

async function authorizeCode(
	cookie: string,
	clientId: string,
	options: { scope?: string; resource?: string } = {},
): Promise<{ code: string; verifier: string; resource: string }> {
	const { verifier, challenge } = pkce();
	const resource = options.resource ?? RESOURCE;
	const params = new URLSearchParams({
		response_type: 'code',
		client_id: clientId,
		redirect_uri: REDIRECT,
		code_challenge: challenge,
		code_challenge_method: 'S256',
		scope: options.scope ?? 'mcp:patterns:read offline_access',
		state: 'state-1',
		resource,
	});
	const start = await authApi(`/oauth2/authorize?${params}`, { headers: { cookie } });
	const location = new URL(start.headers.get('location') as string, ORIGIN);
	const callback = location.pathname === '/auth/authorize' ? await allowOnConsentPage(cookie, location) : location;
	const code = callback.searchParams.get('code');
	if (!code) throw new Error(`no code: ${callback}`);
	return { code, verifier, resource };
}

async function exchange(clientId: string, grant: { code: string; verifier: string; resource: string }) {
	return authApi(
		'/oauth2/token',
		form({
			grant_type: 'authorization_code',
			code: grant.code,
			redirect_uri: REDIRECT,
			client_id: clientId,
			code_verifier: grant.verifier,
			resource: grant.resource,
		}),
	);
}

async function tokensFor(cookie: string, clientId: string, options: { scope?: string; resource?: string } = {}) {
	const response = await exchange(clientId, await authorizeCode(cookie, clientId, options));
	expect(response.status).toBe(200);
	return (await response.json()) as Tokens;
}

async function registerClient(name: string): Promise<string> {
	const response = await authApi('/oauth2/register', {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({
			client_name: name,
			redirect_uris: [REDIRECT],
			token_endpoint_auth_method: 'none',
			grant_types: ['authorization_code', 'refresh_token'],
			response_types: ['code'],
		}),
	});
	expect(response.status).toBe(201);
	return ((await response.json()) as { client_id: string }).client_id;
}

const SMALL = { ...PATTERN_READ_ALLOWANCE, perClientPerDay: 3, perAccountPerDay: 5, sitePerDay: 1_000 };
function endpoint(overrides: Partial<Parameters<typeof createPatternReadEndpoint>[0]> = {}) {
	return createPatternReadEndpoint({
		enabled: true,
		verifyAccess: (request) => verifyResourceAccess(request, PATTERNS),
		ledger: memoryAllowanceLedger(),
		allowance: SMALL,
		jitter: () => 0,
		report: () => {},
		...overrides,
	});
}
const call = (post: ReturnType<typeof endpoint>, token?: string, body?: unknown) =>
	post(mcpRequest(RESOURCE, token, body), '203.0.113.7');

let alice: { cookie: string; userId: string };
let bob: { cookie: string; userId: string };
let appA: string;
let appB: string;

beforeAll(async () => {
	alice = await signIn('alice@example.com');
	bob = await signIn('bob@example.com');
	appA = await registerClient('Example A');
	appB = await registerClient('Example B');
});

afterEach(() => {
	vi.useRealTimers();
	liveness.fail = false;
});

describe('discovery', () => {
	it('challenges a call without a token with the service metadata URL and mcp:patterns:read, before any work', async () => {
		const ledger = { shared: true, charge: vi.fn() };
		const response = await call(endpoint({ ledger }));
		expect(response.status).toBe(401);
		const header = response.headers.get('www-authenticate') ?? '';
		expect(header).toContain(`resource_metadata="${ORIGIN}/.well-known/oauth-protected-resource/api/mcp/patterns"`);
		expect(header).toContain('scope="mcp:patterns:read"');
		expect(ledger.charge).not.toHaveBeenCalled();
	});

	it('the real route and its protected resource metadata answer while the surface is on', async () => {
		type RouteEvent = Parameters<typeof patternsRoute.POST>[0];
		const anonymous = await patternsRoute.POST({
			request: mcpRequest(RESOURCE),
			getClientAddress: () => '198.51.100.9',
		} as unknown as RouteEvent);
		expect(anonymous.status).toBe(401);
		expect(anonymous.headers.get('www-authenticate')).toContain('scope="mcp:patterns:read"');
		type DiscoveryEvent = Parameters<typeof patternsDiscovery.GET>[0];
		const metadata = await patternsDiscovery.GET({} as unknown as DiscoveryEvent);
		expect(metadata.status).toBe(200);
		expect(await metadata.json()).toMatchObject({ resource: RESOURCE, scopes_supported: ['mcp:patterns:read'] });
	});

	it('the authorization server offers the scope once the service is registered', async () => {
		const metadata = (await (await authApi('/.well-known/oauth-authorization-server')).json()) as {
			scopes_supported: string[];
		};
		expect(metadata.scopes_supported).toContain('mcp:patterns:read');
	});
});

describe('no implicit grants to existing clients', () => {
	it('a client without a link to this resource cannot ask for it', async () => {
		const older = await registerClient('Registered before');
		await db.delete(oauthClientResource).where(eq(oauthClientResource.clientId, older));
		const { challenge } = pkce();
		const params = new URLSearchParams({
			response_type: 'code',
			client_id: older,
			redirect_uri: REDIRECT,
			code_challenge: challenge,
			code_challenge_method: 'S256',
			scope: 'mcp:patterns:read',
			state: 'state-1',
			resource: RESOURCE,
		});
		const start = await authApi(`/oauth2/authorize?${params}`, { headers: { cookie: alice.cookie } });
		const location = new URL(start.headers.get('location') ?? `${ORIGIN}/`, ORIGIN);
		expect(location.pathname).not.toBe('/auth/authorize');
		expect(location.searchParams.get('code')).toBeNull();
	});

	it('an earlier MCP 3D authorization does not cover the Pattern MCP: the consent page asks again', async () => {
		const frank = await signIn('frank@example.com');
		const app = await registerClient('Example F');
		const threeD = await tokensFor(frank.cookie, app, { scope: 'mcp:3d:use offline_access', resource: RESOURCE_3D });
		const { challenge } = pkce();
		const params = new URLSearchParams({
			response_type: 'code',
			client_id: app,
			redirect_uri: REDIRECT,
			code_challenge: challenge,
			code_challenge_method: 'S256',
			scope: 'mcp:patterns:read',
			state: 'state-1',
			resource: RESOURCE,
		});
		const start = await authApi(`/oauth2/authorize?${params}`, { headers: { cookie: frank.cookie } });
		expect(new URL(start.headers.get('location') as string, ORIGIN).pathname).toBe('/auth/authorize');

		const widened = await authApi(
			'/oauth2/token',
			form({
				grant_type: 'refresh_token',
				refresh_token: threeD.refresh_token,
				client_id: app,
				resource: RESOURCE,
				scope: 'mcp:patterns:read',
			}),
		);
		expect(widened.status).toBeGreaterThanOrEqual(400);
	});
});

describe('authorized reading', () => {
	it('PKCE, explicit consent and a resource-bound token open the pattern tools', async () => {
		const tokens = await tokensFor(alice.cookie, appA);
		expect(tokens.scope.split(' ')).toContain('mcp:patterns:read');
		const post = endpoint();
		expect((await call(post, tokens.access_token)).status).toBe(200);
		const search = await call(
			post,
			tokens.access_token,
			rpc('tools/call', { name: 'search_patterns', arguments: { query: 'rate limiting' } }),
		);
		expect(search.status).toBe(200);
		expect(await search.text()).toContain('"result"');
	});

	it('refuses a token exchange without the PKCE verifier', async () => {
		const grant = await authorizeCode(alice.cookie, appA);
		const response = await exchange(appA, { ...grant, verifier: pkce().verifier });
		expect(response.status).toBeGreaterThanOrEqual(400);
	});
});

describe('replay and expiry', () => {
	it('an authorization code works once', async () => {
		const grant = await authorizeCode(alice.cookie, appA);
		expect((await exchange(appA, grant)).status).toBe(200);
		expect((await exchange(appA, grant)).status).toBeGreaterThanOrEqual(400);
	});

	it('a rotated-out refresh token is spent', async () => {
		const tokens = await tokensFor(alice.cookie, appA);
		const refresh = () =>
			authApi(
				'/oauth2/token',
				form({ grant_type: 'refresh_token', refresh_token: tokens.refresh_token, client_id: appA, resource: RESOURCE }),
			);
		const first = await refresh();
		expect(first.status).toBe(200);
		const next = (await first.json()) as Tokens;
		expect((await call(endpoint(), next.access_token)).status).toBe(200);
		expect((await refresh()).status).toBeGreaterThanOrEqual(400);
	});

	it('an expired access token is refused', async () => {
		const tokens = await tokensFor(alice.cookie, appA);
		vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 16 * 60_000 });
		const response = await call(endpoint(), tokens.access_token);
		expect(response.status).toBe(401);
		expect(response.headers.get('www-authenticate')).toContain('invalid_token');
	});
});

describe('audience, scope and administrator isolation', () => {
	it('a token for MCP 3D does not open the Pattern MCP, nor the other way round', async () => {
		const threeD = await tokensFor(alice.cookie, appA, { scope: 'mcp:3d:use', resource: RESOURCE_3D });
		expect((await call(endpoint(), threeD.access_token)).status).toBe(401);
		const patterns = await tokensFor(alice.cookie, appA);
		expect((await verifyResourceAccess(mcpRequest(RESOURCE_3D, patterns.access_token), MCP_3D_SERVICE)).ok).toBe(false);
	});

	it('a token for this resource without the scope gets 403 insufficient_scope', async () => {
		const tokens = await tokensFor(alice.cookie, appA, { scope: 'offline_access' });
		const response = await call(endpoint(), tokens.access_token);
		expect(response.status).toBe(403);
		expect(response.headers.get('www-authenticate')).toContain('insufficient_scope');
	});

	it('the administrator machine credential opens nothing here, and an OAuth token opens nothing there', async () => {
		const previous = process.env.MCP_ADMIN_TOKEN;
		process.env.MCP_ADMIN_TOKEN = ADMIN_SECRET;
		try {
			expect((await call(endpoint(), ADMIN_SECRET)).status).toBe(401);
			const tokens = await tokensFor(alice.cookie, appA);
			const check = verifyAdminMcpBearer(mcpRequest(`${ORIGIN}/api/mcp/admin`, tokens.access_token));
			expect(check.ok).toBe(false);
		} finally {
			process.env.MCP_ADMIN_TOKEN = previous;
		}
	});
});

describe('revocation and suspension take effect on the next call', () => {
	it('revoking the application refuses its unexpired token and its refresh token', async () => {
		const carol = await signIn('carol@example.com');
		const tokens = await tokensFor(carol.cookie, appA);
		const post = endpoint();
		expect((await call(post, tokens.access_token)).status).toBe(200);
		const [grant] = await listApplicationAuthorizations(carol.userId);
		expect(await revokeApplicationAuthorization(bob.userId, grant.id)).toBe(false);
		expect(await revokeApplicationAuthorization(carol.userId, grant.id)).toBe(true);
		const after = await call(post, tokens.access_token);
		expect(after.status).toBe(401);
		expect(after.headers.get('www-authenticate')).toContain('invalid_token');
		const refreshed = await authApi(
			'/oauth2/token',
			form({ grant_type: 'refresh_token', refresh_token: tokens.refresh_token, client_id: appA }),
		);
		expect(refreshed.status).toBeGreaterThanOrEqual(400);
	});

	it('a suspended account is refused', async () => {
		const dave = await signIn('dave@example.com');
		const tokens = await tokensFor(dave.cookie, appA);
		await db.update(user).set({ banned: true }).where(eq(user.id, dave.userId));
		expect((await call(endpoint(), tokens.access_token)).status).toBe(401);
	});
});

describe('allowances across applications and accounts', () => {
	it('one application is bounded, another of the same account continues, the account bound holds, and another account is untouched', async () => {
		const erin = await signIn('erin@example.com');
		const erinA = await tokensFor(erin.cookie, appA);
		const erinB = await tokensFor(erin.cookie, appB);
		const bobA = await tokensFor(bob.cookie, appA);
		const post = endpoint();
		const status = async (token: string) => (await call(post, token)).status;

		for (let i = 0; i < SMALL.perClientPerDay; i++) expect(await status(erinA.access_token)).toBe(200);
		const clientRefusal = await call(post, erinA.access_token);
		expect(clientRefusal.status).toBe(429);
		expect(await clientRefusal.json()).toMatchObject({ error: 'exhausted', limit: 'client' });

		expect(await status(erinB.access_token)).toBe(200);
		expect(await status(erinB.access_token)).toBe(200);
		const accountRefusal = await call(post, erinB.access_token);
		expect(await accountRefusal.json()).toMatchObject({ limit: 'account' });

		expect(await status(bobA.access_token)).toBe(200);
	});
});

describe('dependency failure', () => {
	it('answers 503 when liveness cannot be read, and charges nothing', async () => {
		const tokens = await tokensFor(alice.cookie, appA);
		const ledger = { shared: true, charge: vi.fn() };
		liveness.fail = true;
		const response = await call(endpoint({ ledger }), tokens.access_token);
		expect(response.status).toBe(503);
		expect(ledger.charge).not.toHaveBeenCalled();
	});

	it('answers 503 when the allowance store fails, and serves no tool', async () => {
		const tokens = await tokensFor(alice.cookie, appA);
		const ledger = { shared: true, charge: vi.fn(async () => Promise.reject(new Error('quota exceeded'))) };
		const response = await call(endpoint({ ledger }), tokens.access_token);
		expect(response.status).toBe(503);
		expect(await response.text()).not.toContain('search_patterns');
	});
});

describe('legacy access stays as it is', () => {
	it('the anonymous public Pattern MCP still answers without any token', async () => {
		type Event = Parameters<typeof publicPost>[0];
		const response = await publicPost({
			request: mcpRequest(`${ORIGIN}/api/mcp/public`),
			getClientAddress: () => '198.51.100.4',
		} as unknown as Event);
		expect(response.status).toBe(200);
		expect(await response.text()).toContain('search_patterns');
	});
});

describe('connected applications in the account', () => {
	type LoadEvent = Parameters<typeof connectionsPage.load>[0];
	type ActionEvent = Parameters<typeof connectionsPage.actions.revoke>[0];
	type Person = { cookie: string; userId: string };
	const ledger = defaultAllowanceLedger();
	if (!ledger) throw new Error('no development ledger');

	const locals = (person: Person, locale = 'en') => ({ user: { id: person.userId }, locale });
	interface Connection {
		id: string;
		name: string;
		verifiedDomain: string | null;
		services: { id: string; name: string; reach: string }[];
		staysConnected: boolean;
		authorizedOn: string;
		lastActivity: string | null;
		revokeTitle: string;
	}
	interface ConnectionsData {
		title: string;
		authorizations: Connection[];
		allowance: { shared: string; read: string; unavailable: string } | null;
		copy: Record<string, string>;
	}
	async function connections(person: Person, locale = 'en'): Promise<ConnectionsData> {
		const data = await connectionsPage.load({
			locals: locals(person, locale),
			setHeaders() {},
		} as unknown as LoadEvent);
		if (!data) throw new Error('no page data');
		return data as ConnectionsData;
	}
	const submit = (person: Person, fields: Record<string, string>, locale = 'en') =>
		({
			locals: locals(person, locale),
			request: new Request(`${ORIGIN}/account/connections`, form(fields)),
		}) as unknown as ActionEvent;
	const revoke = (person: Person, authorizationId: string) =>
		connectionsPage.actions.revoke(submit(person, { authorizationId }));
	const usage = (person: Person, locale = 'en') => connectionsPage.actions.usage(submit(person, {}, locale));
	const served = (token: string) =>
		patternsRoute.POST({
			request: mcpRequest(RESOURCE, token),
			getClientAddress: () => '198.51.100.21',
		} as unknown as Parameters<typeof patternsRoute.POST>[0]);

	let oscar: Person;
	let peggy: Person;
	let oscarA: Tokens;
	let oscarB: Tokens;
	let peggyA: Tokens;

	beforeAll(async () => {
		oscar = await signIn('oscar@example.com');
		peggy = await signIn('peggy@example.com');
		oscarA = await tokensFor(oscar.cookie, appA);
		oscarB = await tokensFor(oscar.cookie, appB);
		peggyA = await tokensFor(peggy.cookie, appA);
	});

	it('lists each connection with its identity, reach, dates and the shared allowance, and no credential or client id', async () => {
		const data = await connections(oscar);
		expect(data.authorizations.map((authorization) => authorization.name)).toEqual(['Example A', 'Example B']);
		const [first] = data.authorizations;
		expect(first.verifiedDomain).toBeNull();
		expect(first.services).toEqual([
			{ id: 'patterns', name: 'Pattern MCP', reach: expect.stringContaining('read the Velociraptor pattern library') },
		]);
		expect(first.staysConnected).toBe(true);
		expect(first.authorizedOn).toMatch(/^Authorized \w+ \d+, \d{4}$/);
		expect(first.lastActivity).toMatch(/^last active \w+ \d+, \d{4}$/);
		expect(data.allowance?.shared).toContain(
			`${PATTERN_READ_ALLOWANCE.perAccountPerDay.toLocaleString('en')} calls, at most ${PATTERN_READ_ALLOWANCE.perClientPerDay}`,
		);
		const sent = JSON.stringify(data);
		for (const secret of [oscarA.access_token, oscarA.refresh_token, oscarB.refresh_token, appA, appB]) {
			expect(sent).not.toContain(secret);
		}
	});

	it('reads no usage until the account asks, then exactly one read of its own counter', async () => {
		const read = vi.spyOn(ledger, 'used');
		const charged = vi.spyOn(ledger, 'charge');
		try {
			await connections(oscar);
			expect(read).not.toHaveBeenCalled();

			expect((await served(oscarA.access_token)).status).toBe(200);
			expect((await served(oscarA.access_token)).status).toBe(200);
			expect((await served(oscarB.access_token)).status).toBe(200);
			expect((await served(peggyA.access_token)).status).toBe(200);
			charged.mockClear();

			vi.useFakeTimers({ now: new Date().setUTCHours(14, 5, 0, 0), toFake: ['Date'] });
			const mine = await usage(oscar);
			expect(mine).toEqual({ usage: '3 of 1,000 calls used today, read at 14:05 UTC.' });
			expect(read).toHaveBeenCalledTimes(1);
			expect(read.mock.calls[0][0].map((counter) => counter.key)).toEqual([`mcp-patterns:account:${oscar.userId}:day`]);
			expect(await usage(peggy)).toEqual({ usage: '1 of 1,000 calls used today, read at 14:05 UTC.' });
			expect(charged).not.toHaveBeenCalled();
		} finally {
			read.mockRestore();
			charged.mockRestore();
		}
	});

	it('answers in the reader\u2019s language', async () => {
		vi.useFakeTimers({ now: new Date().setUTCHours(14, 5, 0, 0), toFake: ['Date'] });
		expect(await usage(oscar, 'de')).toEqual({ usage: '3 von 1.000 Aufrufen heute genutzt, abgelesen um 14:05 UTC.' });
		const german = await connections(oscar, 'de');
		const russian = await connections(oscar, 'ru');
		expect(german.title).toBe('Verbundene Anwendungen');
		expect(german.allowance?.shared).toContain('1.000 Aufrufe, höchstens 500 je Anwendung');
		expect(german.authorizations[0].revokeTitle).toBe('Example A widerrufen?');
		expect(russian.title).toBe('Подключённые приложения');
		expect(russian.authorizations[0].lastActivity).toMatch(/^последняя активность /);
		const english = await connections(oscar);
		const words = (data: ConnectionsData) => [
			data.title,
			...Object.values(data.copy),
			...Object.values(data.allowance ?? {}),
			data.authorizations[0].authorizedOn,
			data.authorizations[0].services[0].reach,
		];
		for (const [index, word] of words(english).entries()) {
			expect(words(german)[index]).not.toBe(word);
			expect(words(russian)[index]).not.toBe(word);
		}
	});

	it('bounds usage reads per account and stops before the store', async () => {
		const read = vi.spyOn(ledger, 'used');
		try {
			const quinn = await signIn('quinn@example.com');
			for (let i = 0; i < 6; i++) expect(await usage(quinn)).toMatchObject({ usage: expect.stringContaining('0 of') });
			read.mockClear();
			expect(await usage(quinn)).toMatchObject({ status: 429, data: { usage: null } });
			expect(read).not.toHaveBeenCalled();
		} finally {
			read.mockRestore();
		}
	});

	it('another account sees none of these connections and cannot revoke them', async () => {
		const theirs = await connections(peggy);
		expect(theirs.authorizations.map((authorization) => authorization.name)).toEqual(['Example A']);
		const [mine] = (await connections(oscar)).authorizations;
		expect(theirs.authorizations[0].id).not.toBe(mine.id);

		expect(await revoke(peggy, mine.id)).toEqual({ revoked: true });
		expect((await connections(oscar)).authorizations).toHaveLength(2);
		expect((await served(oscarA.access_token)).status).toBe(200);
	});

	it('revoking one application refuses its next call, leaves the other and the account allowance alone, and can be repeated', async () => {
		const read = vi.spyOn(ledger, 'used').mockRejectedValue(new Error('redis down'));
		const charged = vi.spyOn(ledger, 'charge');
		try {
			expect(await usage(oscar)).toMatchObject({ status: 503, data: { usage: null } });
			const [first] = (await connections(oscar)).authorizations;
			expect(await revoke(oscar, first.id)).toEqual({ revoked: true });
			expect(charged).not.toHaveBeenCalled();
			read.mockRestore();

			const refused = await served(oscarA.access_token);
			expect(refused.status).toBe(401);
			expect(refused.headers.get('www-authenticate')).toContain('invalid_token');
			const renewed = await authApi(
				'/oauth2/token',
				form({ grant_type: 'refresh_token', refresh_token: oscarA.refresh_token, client_id: appA }),
			);
			expect(renewed.status).toBeGreaterThanOrEqual(400);

			const before = await ledger.used([accountDayCounter(oscar.userId, PATTERN_READ_ALLOWANCE)], Date.now());
			expect(await revoke(oscar, first.id)).toEqual({ revoked: true });
			expect((await connections(oscar)).authorizations.map((authorization) => authorization.name)).toEqual([
				'Example B',
			]);
			expect((await served(oscarB.access_token)).status).toBe(200);
			expect((await served(peggyA.access_token)).status).toBe(200);
			const after = await ledger.used([accountDayCounter(oscar.userId, PATTERN_READ_ALLOWANCE)], Date.now());
			expect(after[0]).toBe(before[0] + 1);
		} finally {
			read.mockRestore();
			charged.mockRestore();
		}
	});

	it('refuses a revoke that names nothing', async () => {
		expect(await connectionsPage.actions.revoke(submit(oscar, {}))).toMatchObject({ status: 400 });
	});

	it('shows no allowance to an account without a Pattern MCP connection', async () => {
		const rupert = await signIn('rupert@example.com');
		expect((await connections(rupert)).allowance).toBeNull();
		await tokensFor(rupert.cookie, appA, { scope: 'mcp:3d:use offline_access', resource: RESOURCE_3D });
		const data = await connections(rupert);
		expect(data.authorizations[0].services.map((service) => service.id)).toEqual(['3d']);
		expect(data.allowance).toBeNull();
	});
});
