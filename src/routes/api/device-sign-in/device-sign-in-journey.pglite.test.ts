import { randomBytes } from 'node:crypto';
import { APIError } from 'better-auth/api';
import { eq } from 'drizzle-orm';
import { describe, expect, it, vi } from 'vitest';
import { session, user } from '#lib/server/db/schema/auth/index.ts';

vi.mock('#lib/server/db/index.ts', async () => {
	const { createTestDb } = await import('#lib/server/test/db.ts');
	const { db } = await createTestDb();
	return { db };
});
vi.mock('#lib/server/cache/index.ts', () => ({ redis: null }));
vi.mock('$app/env', () => ({ dev: false, building: false, browser: false }));
vi.mock('#lib/server/http/rate-limit.ts', () => ({
	createLimiter: () => ({ limit: async () => ({ success: true, reset: 0 }) }),
	rateLimitResponse: vi.fn(),
}));
vi.mock('#lib/server/http/guards.ts', async (actual) => ({
	...(await actual<typeof import('#lib/server/http/guards.ts')>()),
	isAdmin: (account: { id: string } | null | undefined) => !!account?.id.startsWith('adm_'),
}));
vi.mock('#lib/server/privacy/index.ts', () => ({ maskIp: (ip: string) => ip }));
vi.mock('#lib/server/auth/index.ts', async () => {
	const signIn = await import('#lib/server/auth/device-sign-in.ts');
	const { db } = await import('#lib/server/db/index.ts');
	return {
		siteUrl: new URL('https://www.v10r.test'),
		passkeysEnabled: false,
		auth: {
			api: {
				issueDeviceSignInSession: async ({ body }: { body: { browserSecret: string } }) => {
					const found = await signIn.findRedeemableDeviceSignIn(body.browserSecret);
					if (!found.ok) throw new APIError('GONE', { message: 'request_unavailable' });
					const issued = await insertSession(found.userId);
					if (!(await signIn.redeemDeviceSignIn(found.requestId, found.userId, issued.id))) {
						await db.delete(session).where(eq(session.id, issued.id));
						throw new APIError('GONE', { message: 'request_unavailable' });
					}
					const [account] = await db.select().from(user).where(eq(user.id, found.userId));
					return {
						headers: new Headers({ 'set-cookie': `${SESSION_COOKIE}=${issued.token}; Path=/; HttpOnly; SameSite=Lax` }),
						response: { sessionId: issued.id, account: { name: account.name, email: account.email } },
					};
				},
			},
		},
	};
});

const SESSION_COOKIE = 'better-auth.session_token';

const { db } = await import('#lib/server/db/index.ts');
const { recordAuthentication } = await import('#lib/server/auth/step-up.ts');
const securityPage = await import('../../[[locale=locale]]/account/security/+page.server');
const startRoute = await import('./+server');
const approvalsRoute = await import('./approvals/+server');
const decisionRoute = await import('./approvals/[id]/+server');
const sessionRoute = await import('./session/+server');
const client = await import('#lib/device-sign-in/device-sign-in-client.ts');
const { requesterDevice } = await import('#lib/device-sign-in/requester-device.ts');

const UA = {
	maki: 'Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0',
	laptop: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Safari/537.36',
	phone:
		'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
	desktop:
		'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_6) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Safari/537.36',
};

async function insertSession(userId: string, userAgent?: string) {
	const row = {
		id: `ses_${randomBytes(8).toString('hex')}`,
		userId,
		token: randomBytes(24).toString('hex'),
		userAgent,
		expiresAt: new Date(Date.now() + 60 * 60 * 1000),
	};
	await db.insert(session).values(row);
	return row;
}

async function account(prefix: 'usr' | 'adm', name: string, twoFactorEnabled = false) {
	const id = `${prefix}_${randomBytes(8).toString('hex')}`;
	await db.insert(user).values({ id, name, email: `${id}@example.test`, twoFactorEnabled });
	return { id, name, email: `${id}@example.test` };
}

type Handler = (event: never) => Promise<Response>;

function route(path: string, method: string): { handler: Handler; params: Record<string, string> } | null {
	const base = '/api/device-sign-in';
	const pick = (module: Record<string, unknown>) => module[method] as Handler | undefined;
	if (path === base) {
		const handler = pick(startRoute);
		return handler ? { handler, params: {} } : null;
	}
	if (path === `${base}/approvals`) return { handler: pick(approvalsRoute) as Handler, params: {} };
	if (path === `${base}/session`) return { handler: pick(sessionRoute) as Handler, params: {} };
	const decision = path.match(/^\/api\/device-sign-in\/approvals\/([^/]+)$/);
	if (decision) return { handler: pick(decisionRoute) as Handler, params: { id: decodeURIComponent(decision[1]) } };
	return null;
}

class Browser {
	readonly jar = new Map<string, { value: string; path: string }>();
	statusChecks = 0;

	constructor(
		readonly userAgent: string,
		readonly ip: string,
	) {}

	async locals(): Promise<App.Locals> {
		const token = this.jar.get(SESSION_COOKIE)?.value;
		if (!token) return { user: null, session: null } as unknown as App.Locals;
		const [found] = await db.select().from(session).where(eq(session.token, token));
		if (!found || found.expiresAt <= new Date()) return { user: null, session: null } as unknown as App.Locals;
		const [owner] = await db.select().from(user).where(eq(user.id, found.userId));
		return { user: owner, session: { id: found.id } } as unknown as App.Locals;
	}

	signInWith(token: string) {
		this.jar.set(SESSION_COOKIE, { value: token, path: '/' });
	}

	readonly send = async (input: string, init: RequestInit): Promise<Response> => {
		const method = init.method ?? 'GET';
		const target = route(input, method);
		if (!target) return new Response(null, { status: 405 });
		if (input === '/api/device-sign-in' && method === 'GET') this.statusChecks++;
		const headers = new Headers(init.headers);
		headers.set('user-agent', this.userAgent);
		const request = new Request(`https://www.v10r.test${input}`, { method, headers, body: init.body });
		const jar = this.jar;
		const event = {
			locals: await this.locals(),
			request,
			params: target.params,
			url: new URL(request.url),
			getClientAddress: () => this.ip,
			setHeaders: () => {},
			cookies: {
				get: (name: string) => {
					const cookie = jar.get(name);
					return cookie && input.startsWith(cookie.path) ? cookie.value : undefined;
				},
				set: (name: string, value: string, options: { path?: string }) => {
					jar.set(name, { value, path: options.path ?? '/' });
				},
				delete: (name: string) => {
					jar.delete(name);
				},
			},
		};
		return target.handler(event as never);
	};

	call<T>(path: string, method: 'GET' | 'POST' | 'DELETE' = 'GET', body?: unknown) {
		return client.deviceSignInCall<T>(path, method, body, this.send);
	}
}

async function signedInBrowser(owner: { id: string }, userAgent: string, ip: string) {
	const browser = new Browser(userAgent, ip);
	const own = await insertSession(owner.id, userAgent);
	browser.signInWith(own.token);
	return { browser, sessionId: own.id };
}

type Started = { code: string; expiresAt: string; approvalAddress: string; qrSvg: string };
type Status = { stage: string; approvingAccount: { name: string; email: string } | null };
type Approval = { requestId: string; requesterDevice: string; needsFreshVerification: boolean };

async function startOn(requester: Browser) {
	const started = await requester.call<Started>('', 'POST');
	if (!started.ok) throw new Error(`start refused: ${started.status}`);
	return started.data;
}

async function pairing(options: { requester: Browser; approver: Browser; enter: (started: Started) => string }) {
	const started = await startOn(options.requester);
	const entered = await options.approver.call<Approval>('/approvals', 'POST', { code: options.enter(started) });
	if (!entered.ok) throw new Error(`code refused: ${entered.status}`);
	return { started, request: entered.data };
}

async function revokeFromSecurityPage(browser: Browser, sessionId: string) {
	const body = new FormData();
	body.set('sessionId', sessionId);
	const request = new Request('https://www.v10r.test/account/security?/revokeSession', { method: 'POST', body });
	const answer = await securityPage.actions.revokeSession({ request, locals: await browser.locals() } as never);
	return answer && 'status' in answer ? { refused: answer.status, ...answer.data } : answer;
}

function decide(approver: Browser, requestId: string, decision: 'approve' | 'deny') {
	return approver
		.call<{ stage: 'approved' | 'denied' }>(`/approvals/${encodeURIComponent(requestId)}`, 'POST', { decision })
		.then(client.decisionOutcome);
}

describe('device sign-in through the real HTTP routes, both roles and every direction', () => {
	it('Maki (an administrator, no camera) signs a laptop in by typing the code shown on the laptop', async () => {
		const maki = await account('adm', 'Maki');
		const desk = await signedInBrowser(maki, UA.maki, '198.51.100.7');
		await recordAuthentication('/passkey/verify-authentication', desk.sessionId, true);
		const laptop = new Browser(UA.laptop, '198.51.100.8');

		const { started, request } = await pairing({
			requester: laptop,
			approver: desk.browser,
			enter: (shown) => client.typedSignInCode(shown.code.toLowerCase().replace('-', ' ')),
		});
		expect(started.qrSvg).toContain('<svg');
		expect(requesterDevice(request.requesterDevice)).toEqual({ browser: 'Chrome', system: 'Windows' });
		expect(request.needsFreshVerification).toBe(false);

		expect(await laptop.call<Status>('')).toMatchObject({
			ok: true,
			data: { stage: 'claimed', approvingAccount: null },
		});
		expect(await decide(desk.browser, request.requestId, 'approve')).toBe('approved');
		expect(await laptop.call<Status>('')).toMatchObject({
			ok: true,
			data: { stage: 'approved', approvingAccount: { name: 'Maki', email: maki.email } },
		});

		const redeemed = await laptop.call<{ account: { email: string } }>('/session', 'POST');
		expect(client.redemptionOutcome(redeemed)).toBe('signed-in');
		const laptopLocals = await laptop.locals();
		expect(laptopLocals.user?.id).toBe(maki.id);
		expect(laptopLocals.session?.id).not.toBe(desk.sessionId);
		expect(laptop.jar.has('v10r_device_sign_in')).toBe(false);

		await db.delete(session).where(eq(session.id, laptopLocals.session?.id ?? ''));
		expect((await laptop.locals()).user).toBeNull();
		expect((await desk.browser.locals()).session?.id).toBe(desk.sessionId);
	});

	it('a phone approves a desktop from the scanned QR address, and the desktop session ends on its own', async () => {
		const owner = await account('usr', 'Rin');
		const phone = await signedInBrowser(owner, UA.phone, '203.0.113.20');
		const desktop = new Browser(UA.desktop, '203.0.113.21');

		const { request } = await pairing({
			requester: desktop,
			approver: phone.browser,
			enter: (shown) => client.signInCodeFromFragment(new URL(shown.approvalAddress).hash) ?? '',
		});
		expect(requesterDevice(request.requesterDevice)).toEqual({ browser: 'Chrome', system: 'macOS' });
		expect(await decide(phone.browser, request.requestId, 'approve')).toBe('approved');
		expect(client.redemptionOutcome(await desktop.call('/session', 'POST'))).toBe('signed-in');

		const desktopSession = (await desktop.locals()).session?.id ?? '';
		await db.delete(session).where(eq(session.id, phone.sessionId));
		expect((await phone.browser.locals()).user).toBeNull();
		expect((await desktop.locals()).session?.id).toBe(desktopSession);
	});

	it('a desktop approves a phone by typed code; the phone, once signed in, cannot redeem or start again', async () => {
		const owner = await account('usr', 'Ada');
		const desk = await signedInBrowser(owner, UA.desktop, '192.0.2.30');
		const phone = new Browser(UA.phone, '192.0.2.31');

		const { request } = await pairing({ requester: phone, approver: desk.browser, enter: (shown) => shown.code });
		expect(requesterDevice(request.requesterDevice)).toEqual({ browser: 'Safari', system: 'iPhone' });
		expect(await decide(desk.browser, request.requestId, 'approve')).toBe('approved');
		expect(client.redemptionOutcome(await phone.call('/session', 'POST'))).toBe('signed-in');
		expect((await phone.locals()).user?.id).toBe(owner.id);

		expect(client.redemptionOutcome(await phone.call('/session', 'POST'))).toBe('start-over');
		expect(await phone.call('', 'POST')).toMatchObject({ ok: false, status: 409 });
	});

	it('an administrator who is not freshly authenticated here is sent to verify again, then approves', async () => {
		const admin = await account('adm', 'Root');
		const desk = await signedInBrowser(admin, UA.maki, '198.51.100.40');
		const laptop = new Browser(UA.laptop, '198.51.100.41');

		const { request } = await pairing({ requester: laptop, approver: desk.browser, enter: (shown) => shown.code });
		expect(request.needsFreshVerification).toBe(true);
		expect(await decide(desk.browser, request.requestId, 'approve')).toBe('verify-again');
		expect(await laptop.call<Status>('')).toMatchObject({ ok: true, data: { stage: 'claimed' } });

		await recordAuthentication('/two-factor/verify-totp', desk.sessionId, false);
		expect(await decide(desk.browser, request.requestId, 'approve')).toBe('approved');
		expect(client.redemptionOutcome(await laptop.call('/session', 'POST'))).toBe('signed-in');
	});

	it('a denial reaches the requesting browser and nothing can be redeemed', async () => {
		const owner = await account('usr', 'Kim');
		const phone = await signedInBrowser(owner, UA.phone, '203.0.113.50');
		const laptop = new Browser(UA.laptop, '203.0.113.51');

		const { request } = await pairing({ requester: laptop, approver: phone.browser, enter: (shown) => shown.code });
		expect(await decide(phone.browser, request.requestId, 'deny')).toBe('denied');
		expect(await laptop.call<Status>('')).toMatchObject({
			ok: true,
			data: { stage: 'denied', approvingAccount: null },
		});
		expect(client.redemptionOutcome(await laptop.call('/session', 'POST'))).toBe('start-over');
		expect((await laptop.locals()).user).toBeNull();
	});

	it('a request cancelled on the requesting browser is gone for the approver', async () => {
		const owner = await account('usr', 'Lee');
		const desk = await signedInBrowser(owner, UA.desktop, '192.0.2.60');
		const phone = new Browser(UA.phone, '192.0.2.61');

		const { request } = await pairing({ requester: phone, approver: desk.browser, enter: (shown) => shown.code });
		expect(await phone.call('', 'DELETE')).toMatchObject({ ok: true });
		expect(await decide(desk.browser, request.requestId, 'approve')).toBe('gone');
		expect(await phone.call<Status>('')).toMatchObject({ ok: false, status: 404 });
	});

	it('a code shown on one browser cannot be entered by a signed-out browser or decided by another account', async () => {
		const owner = await account('usr', 'Mo');
		const stranger = await account('usr', 'Eve');
		const desk = await signedInBrowser(owner, UA.desktop, '192.0.2.70');
		const other = await signedInBrowser(stranger, UA.phone, '192.0.2.71');
		const laptop = new Browser(UA.laptop, '192.0.2.72');
		const signedOut = new Browser(UA.phone, '192.0.2.73');

		const started = await startOn(laptop);
		expect(await signedOut.call('/approvals', 'POST', { code: started.code })).toMatchObject({
			ok: false,
			status: 401,
		});
		const entered = await desk.browser.call<Approval>('/approvals', 'POST', { code: started.code });
		if (!entered.ok) throw new Error('code refused');
		expect(await other.browser.call('/approvals', 'POST', { code: started.code })).toMatchObject({
			ok: false,
			status: 404,
		});
		expect(await decide(other.browser, entered.data.requestId, 'approve')).toBe('gone');
		expect(await laptop.call<Status>('')).toMatchObject({ ok: true, data: { stage: 'claimed' } });
	});

	it('an expired code can no longer be entered, decided or redeemed, and the requesting browser is told', async () => {
		vi.useFakeTimers({ toFake: ['Date'] });
		try {
			const owner = await account('usr', 'Noa');
			const desk = await signedInBrowser(owner, UA.desktop, '192.0.2.80');
			const laptop = new Browser(UA.laptop, '192.0.2.81');
			const unentered = await startOn(laptop);

			const phone = new Browser(UA.phone, '192.0.2.82');
			const { started, request } = await pairing({ requester: phone, approver: desk.browser, enter: (s) => s.code });
			expect(await decide(desk.browser, request.requestId, 'approve')).toBe('approved');

			vi.setSystemTime(new Date(Date.parse(started.expiresAt) + 1));
			expect(await laptop.call<Status>('')).toMatchObject({ ok: true, data: { stage: 'expired' } });
			expect(await desk.browser.call('/approvals', 'POST', { code: unentered.code })).toMatchObject({
				ok: false,
				status: 404,
			});
			expect(await phone.call<Status>('')).toMatchObject({ ok: true, data: { stage: 'expired' } });
			expect(client.redemptionOutcome(await phone.call('/session', 'POST'))).toBe('start-over');
			expect((await phone.locals()).user).toBeNull();
		} finally {
			vi.useRealTimers();
		}
	});

	it('Account → Security revokes the device-issued session on its own; that session needs its own second factor to revoke others', async () => {
		const owner = await account('usr', 'Sam', true);
		const desk = await signedInBrowser(owner, UA.desktop, '192.0.2.90');
		await recordAuthentication('/two-factor/verify-totp', desk.sessionId, false);
		const laptop = new Browser(UA.laptop, '192.0.2.91');

		const { request } = await pairing({ requester: laptop, approver: desk.browser, enter: (s) => s.code });
		expect(await decide(desk.browser, request.requestId, 'approve')).toBe('approved');
		expect(client.redemptionOutcome(await laptop.call('/session', 'POST'))).toBe('signed-in');
		const laptopSession = (await laptop.locals()).session?.id ?? '';

		expect(await revokeFromSecurityPage(laptop, desk.sessionId)).toMatchObject({ refused: 403, stepUpRequired: true });
		expect((await desk.browser.locals()).session?.id).toBe(desk.sessionId);

		expect(await revokeFromSecurityPage(desk.browser, laptopSession)).toEqual({ success: true });
		expect((await laptop.locals()).user).toBeNull();
		expect((await desk.browser.locals()).session?.id).toBe(desk.sessionId);
	});
});
