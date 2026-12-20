import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('#lib/server/cache/index.ts', () => ({ redis: null }));
vi.mock('$app/env', () => ({ dev: false, building: false, browser: false }));
vi.mock('#lib/server/http/guards.ts', () => ({ isAdmin: (user: { id: string }) => user.id === 'usr_admin' }));
vi.mock('#lib/server/http/rate-limit.ts', () => ({
	createLimiter: () => ({ limit: async () => ({ success: true }) }),
	rateLimitResponse: vi.fn(),
}));

const { approverOf } = await import('./device-sign-in-request.ts');
const { recordAuthentication } = await import('#lib/server/auth/step-up.ts');

function signedIn(userId: string, sessionId: string) {
	return { user: { id: userId }, session: { id: sessionId } } as unknown as App.Locals;
}

afterEach(() => {
	vi.useRealTimers();
});

describe('who may approve a device sign-in as a freshly authenticated administrator', () => {
	it("the admin session that signed in moments ago, and none of the account's other sessions", async () => {
		await recordAuthentication('/magic-link/verify', 'ses_phone', true);
		expect((await approverOf(signedIn('usr_admin', 'ses_phone')))?.freshlyVerified).toBe(true);
		expect((await approverOf(signedIn('usr_admin', 'ses_desk')))?.freshlyVerified).toBe(false);
	});

	it('a session just issued by a device sign-in starts without proof, so it cannot re-pair at once', async () => {
		await recordAuthentication('/two-factor/verify-totp', 'ses_approving', false);
		await recordAuthentication('/issue-device-sign-in-session', 'ses_paired_laptop', true);
		expect((await approverOf(signedIn('usr_admin', 'ses_approving')))?.freshlyVerified).toBe(true);
		expect((await approverOf(signedIn('usr_admin', 'ses_paired_laptop')))?.freshlyVerified).toBe(false);
	});

	it('a proof older than the window no longer counts', async () => {
		vi.useFakeTimers();
		await recordAuthentication('/callback/:id', 'ses_old', true);
		vi.advanceTimersByTime(11 * 60 * 1000);
		expect((await approverOf(signedIn('usr_admin', 'ses_old')))?.freshlyVerified).toBe(false);
	});

	it('ordinary accounts never need it, and a visitor without a session is no approver', async () => {
		expect(await approverOf(signedIn('usr_member', 'ses_member'))).toEqual({
			userId: 'usr_member',
			sessionId: 'ses_member',
			isAdmin: false,
			freshlyVerified: false,
		});
		expect(await approverOf({ user: null, session: null } as unknown as App.Locals)).toBeNull();
	});
});
