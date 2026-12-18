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
		expect(sessions.verify(`${token.slice(0, -1)}${token.endsWith('A') ? 'B' : 'A'}`)).toBeNull();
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
			const admission = sessions.reserve(a, null);
			if (!admission.admitted) throw new Error('expected admission');
			sessions.settle(admission.reservation, id);
		}
		expect(sessions.reserve(a, null)).toEqual({ admitted: false, reason: 'session_allowance_spent' });

		const b = sessions.open(undefined).session;
		const c = sessions.open(undefined).session;
		expect(sessions.reserve(b, null)).toMatchObject({ admitted: true });
		expect(sessions.reserve(b, null)).toMatchObject({ admitted: true });
		expect(sessions.reserve(c, null)).toMatchObject({ admitted: true });
		expect(sessions.reserve(c, null)).toEqual({ admitted: false, reason: 'allowance_spent' });
	});

	it('counts starts still in flight before any of them is bound', () => {
		const sessions = createSimulatorSessions({ ...LIMITS, attemptsPerProcess: 50 });
		const a = sessions.open(undefined).session;
		expect(sessions.reserve(a, 'k1')).toMatchObject({ admitted: true });
		expect(sessions.reserve(a, 'k2')).toMatchObject({ admitted: true });
		expect(sessions.reserve(a, 'k3')).toEqual({ admitted: false, reason: 'session_allowance_spent' });
		expect(a.attempts).toEqual([]);
	});

	it('lets copies of one request key share a slot, in flight and after it settled', () => {
		const sessions = createSimulatorSessions({ ...LIMITS, attemptsPerProcess: 50 });
		const a = sessions.open(undefined).session;
		const first = sessions.reserve(a, 'k1');
		const copy = sessions.reserve(a, 'k1');
		const other = sessions.reserve(a, 'k2');
		if (!first.admitted || !copy.admitted || !other.admitted) throw new Error('expected admissions');
		expect(sessions.reserve(a, 'k3')).toMatchObject({ admitted: false });
		sessions.settle(first.reservation, 'attempt-1');
		sessions.settle(copy.reservation, 'attempt-1');
		sessions.settle(other.reservation, 'attempt-2');
		expect(a.attempts).toEqual(['attempt-1', 'attempt-2']);
		expect(sessions.reserve(a, 'k1')).toMatchObject({ admitted: true });
		expect(sessions.reserve(a, 'k3')).toMatchObject({ admitted: false, reason: 'session_allowance_spent' });
	});

	it('frees the slot of a start that failed, without refunding the process bound', () => {
		const sessions = createSimulatorSessions({ ...LIMITS, attemptsPerProcess: 3 });
		const a = sessions.open(undefined).session;
		for (let failed = 0; failed < 3; failed += 1) {
			const admission = sessions.reserve(a, `k${failed}`);
			if (!admission.admitted) throw new Error('expected admission');
			sessions.settle(admission.reservation, null);
		}
		expect(a.attempts).toEqual([]);
		expect(sessions.reserve(a, 'k9')).toEqual({ admitted: false, reason: 'allowance_spent' });
	});

	it('forgets the oldest browser beyond the session bound', () => {
		const sessions = createSimulatorSessions(LIMITS);
		const first = sessions.open(undefined).token;
		for (let i = 0; i < LIMITS.sessions; i += 1) sessions.open(undefined);
		expect(sessions.verify(first)).toBeNull();
	});
});
