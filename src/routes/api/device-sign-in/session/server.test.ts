import { APIError } from 'better-auth/api';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { issue } = vi.hoisted(() => ({ issue: vi.fn() }));
vi.mock('#lib/server/auth/index.ts', () => ({ auth: { api: { issueDeviceSignInSession: issue } } }));
vi.mock('#lib/server/http/rate-limit.ts', () => ({
	createLimiter: () => ({ limit: async () => ({ success: true }) }),
	rateLimitResponse: vi.fn(),
}));

const { POST } = await import('./+server');
const { DEVICE_SIGN_IN_COOKIE } = await import('../device-sign-in-request.ts');

function redeemFrom(session: unknown = null) {
	const set = vi.fn();
	const del = vi.fn();
	const event = {
		locals: { session },
		request: new Request('https://example.test/api/device-sign-in/session', { method: 'POST' }),
		cookies: {
			get: (name: string) => (name === DEVICE_SIGN_IN_COOKIE ? 'browser-secret' : undefined),
			set,
			delete: del,
		},
		getClientAddress: () => '203.0.113.9',
		setHeaders: vi.fn(),
	};
	return { event, set, del, respond: () => POST(event as unknown as Parameters<typeof POST>[0]) };
}

beforeEach(() => {
	vi.clearAllMocks();
});

describe('device sign-in redemption HTTP contract', () => {
	it('signs the browser in only after the session was issued and recorded', async () => {
		issue.mockResolvedValueOnce({
			headers: new Headers({ 'set-cookie': 'better-auth.session_token=tok.sig; Path=/; HttpOnly' }),
			response: { sessionId: 'ses_new', account: { name: 'Maki', email: 'maki@example.test' } },
		});
		const { respond, set, del } = redeemFrom();
		const response = await respond();
		expect(response.status).toBe(200);
		expect(await response.json()).toMatchObject({ data: { signedIn: true, account: { email: 'maki@example.test' } } });
		expect(issue).toHaveBeenCalledWith(expect.objectContaining({ body: { browserSecret: 'browser-secret' } }));
		expect(set).toHaveBeenCalledWith('better-auth.session_token', 'tok.sig', expect.anything());
		expect(del).toHaveBeenCalledWith(DEVICE_SIGN_IN_COOKIE, expect.anything());
	});

	it('a request that is no longer redeemable reports 410 and sets no session cookie', async () => {
		issue.mockRejectedValueOnce(new APIError('GONE', { message: 'request_unavailable' }));
		const { respond, set, del } = redeemFrom();
		expect((await respond()).status).toBe(410);
		expect(set).not.toHaveBeenCalled();
		expect(del).toHaveBeenCalledWith(DEVICE_SIGN_IN_COOKIE, expect.anything());
	});

	it('a refused account reports 403 and sets no session cookie', async () => {
		issue.mockRejectedValueOnce(new APIError('FORBIDDEN', { message: 'account_banned' }));
		const { respond, set } = redeemFrom();
		expect((await respond()).status).toBe(403);
		expect(set).not.toHaveBeenCalled();
	});

	it('a failure while issuing or recording reports 503, sets no cookie and keeps the request for a retry', async () => {
		issue.mockRejectedValueOnce(new Error('connection terminated'));
		const { respond, set, del } = redeemFrom();
		expect((await respond()).status).toBe(503);
		expect(set).not.toHaveBeenCalled();
		expect(del).not.toHaveBeenCalled();
	});

	it('a browser that is already signed in is refused before anything is issued', async () => {
		const { respond } = redeemFrom({ id: 'ses_existing' });
		expect((await respond()).status).toBe(409);
		expect(issue).not.toHaveBeenCalled();
	});
});
