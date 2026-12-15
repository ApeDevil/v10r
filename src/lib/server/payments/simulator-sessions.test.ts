import { describe, expect, it } from 'vitest';
import { createSimulatorSessions } from './simulator-sessions';

const LIMITS = { sessions: 3, attemptsPerSession: 2, attemptsPerProcess: 5, remembered: 2 };

describe('createSimulatorSessions', () => {
	it('issues an unguessable token and verifies only tokens it issued', () => {
		const sessions = createSimulatorSessions(LIMITS);
		const { token, session, issued } = sessions.open(undefined);
		expect(issued).toBe(true);
		expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
		expect(sessions.verify(token)).toBe(session);
		expect(sessions.open(token)).toMatchObject({ token, session, issued: false });
		expect(sessions.verify(`${token.slice(0, -1)}A`)).toBeNull();
		expect(sessions.verify('a'.repeat(43))).toBeNull();
		expect(sessions.verify(undefined)).toBeNull();
	});

	it('replaces a forged or forgotten token with a new session', () => {
		const sessions = createSimulatorSessions(LIMITS);
		const opened = sessions.open('b'.repeat(43));
		expect(opened.issued).toBe(true);
		expect(opened.token).not.toBe('b'.repeat(43));
	});

	it('keeps two browsers apart: ownership, history and request keys', () => {
		const sessions = createSimulatorSessions(LIMITS);
		const a = sessions.open(undefined).session;
		const b = sessions.open(undefined).session;
		sessions.bind(a, 'attempt-a');
		expect(sessions.owns(a, 'attempt-a')).toBe(true);
		expect(sessions.owns(b, 'attempt-a')).toBe(false);
		expect(sessions.history(b)).toEqual([]);
		expect(sessions.requestKey(a, 'same-form-key')).not.toBe(sessions.requestKey(b, 'same-form-key'));
		expect(sessions.requestKey(a, null)).toBeNull();
	});

	it('remembers the newest attempts first, within the bound', () => {
		const sessions = createSimulatorSessions({ ...LIMITS, attemptsPerSession: 5 });
		const a = sessions.open(undefined).session;
		for (const id of ['one', 'two', 'three']) sessions.bind(a, id);
		expect(sessions.history(a)).toEqual(['three', 'two']);
	});

	it('bounds attempts per browser and per process', () => {
		const sessions = createSimulatorSessions(LIMITS);
		const a = sessions.open(undefined).session;
		for (const id of ['a1', 'a2']) {
			expect(sessions.admit(a)).toEqual({ admitted: true });
			sessions.bind(a, id);
		}
		expect(sessions.admit(a)).toEqual({ admitted: false, reason: 'session_allowance_spent' });

		const b = sessions.open(undefined).session;
		const c = sessions.open(undefined).session;
		expect(sessions.admit(b)).toEqual({ admitted: true });
		expect(sessions.admit(b)).toEqual({ admitted: true });
		expect(sessions.admit(c)).toEqual({ admitted: true });
		expect(sessions.admit(c)).toEqual({ admitted: false, reason: 'allowance_spent' });
	});

	it('forgets the oldest browser beyond the session bound', () => {
		const sessions = createSimulatorSessions(LIMITS);
		const first = sessions.open(undefined).token;
		for (let i = 0; i < LIMITS.sessions; i += 1) sessions.open(undefined);
		expect(sessions.verify(first)).toBeNull();
	});
});
