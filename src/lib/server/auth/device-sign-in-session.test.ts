import { betterAuth } from 'better-auth';
import { memoryAdapter } from 'better-auth/adapters/memory';
import { APIError } from 'better-auth/api';
import { describe, expect, it, vi } from 'vitest';
import { type DeviceSignInRedemption, deviceSignInSessions } from './device-sign-in-session';

const TEST_PROVISIONING = { method: 'email-otp' };
const ORIGIN = 'https://www.v10r.test';
const REQUESTER_HEADERS = {
	'user-agent': 'Mozilla/5.0 (X11; Linux x86_64) Firefox/140.0',
	'x-client-ip': '203.0.113.9',
};

const BROWSER_SECRET = 'browser-secret';
const REQUEST_ID = 'dsi_test';

interface Pairing {
	userId: string;
	redeem: DeviceSignInRedemption['redeem'];
}

function redemptionFor(pairing: Pairing) {
	return {
		find: vi.fn(async (browserSecret: string) =>
			browserSecret === BROWSER_SECRET
				? { ok: true as const, requestId: REQUEST_ID, userId: pairing.userId }
				: { ok: false as const, reason: 'unavailable' as const },
		),
		redeem: vi.fn((requestId: string, userId: string, issuedSessionId: string) =>
			pairing.redeem(requestId, userId, issuedSessionId),
		),
	};
}

function testAuthWith(redemption: DeviceSignInRedemption, refuseSessionsFor: string[] = []) {
	const store: Record<string, Record<string, unknown>[]> = { user: [], session: [], account: [], verification: [] };
	return betterAuth({
		database: memoryAdapter(store),
		secret: 'device-sign-in-test-secret-that-is-long-enough',
		baseURL: ORIGIN,
		advanced: { ipAddress: { ipAddressHeaders: ['x-client-ip'] } },
		databaseHooks: {
			session: {
				create: {
					before: async (session) => {
						if (refuseSessionsFor.includes(session.userId)) {
							throw new APIError('FORBIDDEN', { message: 'account_banned' });
						}
						return { data: session };
					},
				},
			},
		},
		plugins: [deviceSignInSessions(redemption)],
	});
}

async function accountWithSession(redeem: Pairing['redeem'] = async () => true, refuseSessionsFor: string[] = []) {
	const pairing: Pairing = { userId: '', redeem };
	const redemption = redemptionFor(pairing);
	const auth = testAuthWith(redemption, refuseSessionsFor);
	const context = await auth.$context;
	const user = await context.internalAdapter.createUser(
		{ email: `maki-${crypto.randomUUID()}@example.test`, name: 'Maki' },
		TEST_PROVISIONING,
	);
	pairing.userId = user.id;
	const approving = await context.internalAdapter.createSession(user.id, false);
	return { auth, context, user, approving, redemption };
}

async function sessionsOf(context: Awaited<ReturnType<typeof testAuthWith>['$context']>, userId: string) {
	return context.internalAdapter.listSessions(userId);
}

function issue(auth: ReturnType<typeof testAuthWith>, browserSecret = BROWSER_SECRET) {
	return auth.api.issueDeviceSignInSession({
		body: { browserSecret },
		headers: new Headers(REQUESTER_HEADERS),
		returnHeaders: true,
	});
}

function sessionCookieOf(headers: Headers): string {
	const setCookie = headers.get('set-cookie') ?? '';
	const match = setCookie.match(/((?:__Secure-)?better-auth\.session_token)=([^;]+)/);
	if (!match) throw new Error(`no session cookie in ${setCookie}`);
	return `${match[1]}=${match[2]}`;
}

describe('device sign-in session issue', () => {
	it('issues a new, independent session to the requesting browser, records it, then sets its cookie', async () => {
		const { auth, context, user, approving, redemption } = await accountWithSession();
		const { headers, response } = await issue(auth);
		expect(response.sessionId).not.toBe(approving.id);
		expect(response.account).toEqual({ name: 'Maki', email: user.email });
		expect(redemption.redeem).toHaveBeenCalledWith(REQUEST_ID, user.id, response.sessionId);

		const token = decodeURIComponent(sessionCookieOf(headers).split('=')[1] ?? '').split('.')[0] ?? '';
		const issued = await context.internalAdapter.findSession(token);
		expect(issued?.session.id).toBe(response.sessionId);
		expect(issued?.session.userAgent).toBe(REQUESTER_HEADERS['user-agent']);
		expect(issued?.session.token).not.toBe(approving.token);

		const signedIn = await auth.api.getSession({ headers: new Headers({ cookie: sessionCookieOf(headers) }) });
		expect(signedIn?.user.id).toBe(user.id);

		await context.internalAdapter.deleteSession(issued?.session.token ?? '');
		expect(await context.internalAdapter.findSession(approving.token)).not.toBeNull();
		expect(await context.internalAdapter.findSession(issued?.session.token ?? '')).toBeNull();
	});

	it('a request that cannot be recorded as redeemed delivers no cookie and leaves no session behind', async () => {
		const { auth, context, user } = await accountWithSession(async () => false);
		await expect(issue(auth)).rejects.toMatchObject({ status: 'GONE' });
		expect(await sessionsOf(context, user.id)).toHaveLength(1);
	});

	it('a failure while recording the redemption delivers no cookie and leaves no session behind', async () => {
		const { auth, context, user } = await accountWithSession(async () => {
			throw new Error('connection terminated');
		});
		await expect(issue(auth)).rejects.toThrow(/connection terminated/);
		expect(await sessionsOf(context, user.id)).toHaveLength(1);
	});

	it('a browser without a redeemable request gets nothing, and no session is created', async () => {
		const { auth, context, user, redemption } = await accountWithSession();
		await expect(issue(auth, 'another-browser')).rejects.toMatchObject({ status: 'GONE' });
		expect(redemption.redeem).not.toHaveBeenCalled();
		expect(await sessionsOf(context, user.id)).toHaveLength(1);
	});

	it('is reachable only from server code, never over HTTP', async () => {
		const { auth } = await accountWithSession();
		const response = await auth.handler(
			new Request(`${ORIGIN}/api/auth/issue-device-sign-in-session`, {
				method: 'POST',
				headers: { 'content-type': 'application/json', origin: ORIGIN },
				body: JSON.stringify({ browserSecret: BROWSER_SECRET }),
			}),
		);
		expect(response.status).toBe(404);
		expect(response.headers.get('set-cookie') ?? '').not.toContain('session_token');
	});

	it('refuses an account whose sessions the site refuses, without redeeming the request', async () => {
		const refused = await accountWithSession(async () => true, ['usr_refused']);
		const banned = await refused.context.internalAdapter.createUser(
			{ id: 'usr_refused', email: 'refused@example.test', name: 'Refused' },
			TEST_PROVISIONING,
		);
		refused.redemption.find.mockResolvedValueOnce({ ok: true, requestId: REQUEST_ID, userId: banned.id });
		await expect(issue(refused.auth)).rejects.toThrow(/account_banned/);

		refused.redemption.find.mockResolvedValueOnce({ ok: true, requestId: REQUEST_ID, userId: 'usr_missing' });
		await expect(issue(refused.auth)).rejects.toThrow();
		expect(refused.redemption.redeem).not.toHaveBeenCalled();
	});
});
