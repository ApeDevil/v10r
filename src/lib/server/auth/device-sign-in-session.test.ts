import { betterAuth } from 'better-auth';
import { memoryAdapter } from 'better-auth/adapters/memory';
import { APIError } from 'better-auth/api';
import { describe, expect, it } from 'vitest';
import { deviceSignInSessions } from './device-sign-in-session';

const TEST_PROVISIONING = { method: 'email-otp' };
const ORIGIN = 'https://www.v10r.test';
const REQUESTER_HEADERS = {
	'user-agent': 'Mozilla/5.0 (X11; Linux x86_64) Firefox/140.0',
	'x-client-ip': '203.0.113.9',
};

function testAuth(refuseSessionsFor: string[] = []) {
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
		plugins: [deviceSignInSessions()],
	});
}

async function accountWithSession(auth: ReturnType<typeof testAuth>) {
	const context = await auth.$context;
	const user = await context.internalAdapter.createUser(
		{ email: `maki-${crypto.randomUUID()}@example.test`, name: 'Maki' },
		TEST_PROVISIONING,
	);
	const approving = await context.internalAdapter.createSession(user.id, false);
	return { context, user, approving };
}

function sessionCookieOf(headers: Headers): string {
	const setCookie = headers.get('set-cookie') ?? '';
	const match = setCookie.match(/((?:__Secure-)?better-auth\.session_token)=([^;]+)/);
	if (!match) throw new Error(`no session cookie in ${setCookie}`);
	return `${match[1]}=${match[2]}`;
}

describe('device sign-in session issue', () => {
	it('issues a new, independent session to the requesting browser and sets its cookie', async () => {
		const auth = testAuth();
		const { context, user, approving } = await accountWithSession(auth);
		const { headers, response } = await auth.api.issueDeviceSignInSession({
			body: { userId: user.id },
			headers: new Headers(REQUESTER_HEADERS),
			returnHeaders: true,
		});
		expect(response.sessionId).not.toBe(approving.id);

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

	it('is reachable only from server code, never over HTTP', async () => {
		const auth = testAuth();
		const { user } = await accountWithSession(auth);
		const response = await auth.handler(
			new Request(`${ORIGIN}/api/auth/issue-device-sign-in-session`, {
				method: 'POST',
				headers: { 'content-type': 'application/json', origin: ORIGIN },
				body: JSON.stringify({ userId: user.id }),
			}),
		);
		expect(response.status).toBe(404);
		expect(response.headers.get('set-cookie') ?? '').not.toContain('session_token');
	});

	it('refuses an account whose sessions the site refuses, and an unknown account', async () => {
		const auth = testAuth(['usr_refused']);
		const context = await auth.$context;
		const banned = await context.internalAdapter.createUser(
			{ id: 'usr_refused', email: 'refused@example.test', name: 'Refused' },
			TEST_PROVISIONING,
		);
		await expect(
			auth.api.issueDeviceSignInSession({ body: { userId: 'usr_missing' }, headers: new Headers(REQUESTER_HEADERS) }),
		).rejects.toThrow();
		await expect(
			auth.api.issueDeviceSignInSession({ body: { userId: banned.id }, headers: new Headers(REQUESTER_HEADERS) }),
		).rejects.toThrow(/account_banned/);
	});
});
