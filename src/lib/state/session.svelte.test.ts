import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('$app/env', () => ({ browser: true }));

const { createSessionState } = await import('./session.svelte');

const user = { id: 'user_1', email: 'reader@example.com' };
const expiringIn = (seconds: number) => ({ expiresAt: new Date(Date.now() + seconds * 1000), user });

beforeEach(() => {
	vi.useFakeTimers();
});
afterEach(() => {
	vi.useRealTimers();
});

describe('session lifecycle state', () => {
	it('warns in the last five minutes, then expires', () => {
		const session = createSessionState(expiringIn(302));
		vi.advanceTimersByTime(1000);
		expect(session.status).toBe('valid');
		vi.advanceTimersByTime(1000);
		expect(session.status).toBe('warning');
		vi.advanceTimersByTime(300_000);
		expect(session.status).toBe('expired');
		expect(session.timeRemaining).toBe(0);
		expect(vi.getTimerCount()).toBe(0);
	});

	it('a renewal ends the warning; an answer with the old expiry brings it back', () => {
		const session = createSessionState(expiringIn(120));
		vi.advanceTimersByTime(1000);
		session.updateSession(expiringIn(119));
		vi.advanceTimersByTime(1000);
		expect(session.status).toBe('warning');
		session.updateSession(expiringIn(7 * 86_400));
		vi.advanceTimersByTime(1000);
		expect(session.status).toBe('valid');
		session.destroy();
	});

	it('dismissing the warning hides it but not the expiry', () => {
		const session = createSessionState(expiringIn(60));
		vi.advanceTimersByTime(1000);
		session.dismissWarning();
		expect(session.warningDismissed).toBe(true);
		vi.advanceTimersByTime(60_000);
		expect(session.status).toBe('expired');
	});

	it('losing the account clears who was signed in and stops the clock', () => {
		const session = createSessionState(expiringIn(600));
		expect(session.user).toEqual(user);
		session.updateSession(null);
		expect(session.status).toBe('revoked');
		expect(session.user).toBeNull();
		expect(vi.getTimerCount()).toBe(0);
	});
});
