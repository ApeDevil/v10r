export interface SimulatorSessionLimits {
	sessions: number;
	attemptsPerSession: number;
	attemptsPerProcess: number;
	remembered: number;
}

export interface SimulatorSession {
	readonly keyspace: string;
	readonly attempts: readonly string[];
}

export interface SimulatorReservation {
	readonly session: SimulatorSession;
	readonly requestKey: string | null;
}

export type SimulatorAdmission =
	| { admitted: true; reservation: SimulatorReservation }
	| { admitted: false; reason: 'session_allowance_spent' | 'allowance_spent' };

interface SessionRecord {
	keyspace: string;
	attempts: string[];
	reserved: Map<string | null, number>;
	settledKeys: Set<string>;
}

const TOKEN = /^[A-Za-z0-9_-]{43}$/;

function randomToken(bytes: number): string {
	return Buffer.from(crypto.getRandomValues(new Uint8Array(bytes))).toString('base64url');
}

function slotsInFlight(record: SessionRecord): number {
	let slots = 0;
	for (const [requestKey, holders] of record.reserved) slots += requestKey === null ? holders : 1;
	return slots;
}

export function createSimulatorSessions(limits: SimulatorSessionLimits) {
	const sessions = new Map<string, SessionRecord>();
	let attemptsAdmitted = 0;

	function verify(token: string | undefined): SimulatorSession | null {
		if (!token || !TOKEN.test(token)) return null;
		return sessions.get(token) ?? null;
	}

	function issue(): { token: string; session: SimulatorSession } {
		const token = randomToken(32);
		const record: SessionRecord = {
			keyspace: randomToken(12),
			attempts: [],
			reserved: new Map(),
			settledKeys: new Set(),
		};
		sessions.set(token, record);
		while (sessions.size > limits.sessions) {
			const oldest = sessions.keys().next().value;
			if (oldest === undefined) break;
			sessions.delete(oldest);
		}
		return { token, session: record };
	}

	function recordOf(session: SimulatorSession): SessionRecord {
		return session as SessionRecord;
	}

	function bind(session: SimulatorSession, attemptId: string) {
		const record = recordOf(session);
		if (!record.attempts.includes(attemptId)) record.attempts.push(attemptId);
	}

	return {
		verify,
		open(token: string | undefined): { token: string; session: SimulatorSession; issued: boolean } {
			const session = verify(token);
			if (session && token) return { token, session, issued: false };
			return { ...issue(), issued: true };
		},
		owns(session: SimulatorSession, attemptId: string): boolean {
			return session.attempts.includes(attemptId);
		},
		reserve(session: SimulatorSession, requestKey: string | null): SimulatorAdmission {
			const record = recordOf(session);
			const joins = requestKey !== null && (record.settledKeys.has(requestKey) || record.reserved.has(requestKey));
			if (!joins) {
				if (attemptsAdmitted >= limits.attemptsPerProcess) return { admitted: false, reason: 'allowance_spent' };
				if (record.attempts.length + slotsInFlight(record) >= limits.attemptsPerSession) {
					return { admitted: false, reason: 'session_allowance_spent' };
				}
				attemptsAdmitted += 1;
			}
			record.reserved.set(requestKey, (record.reserved.get(requestKey) ?? 0) + 1);
			return { admitted: true, reservation: { session, requestKey } };
		},
		settle(reservation: SimulatorReservation, attemptId: string | null) {
			const record = recordOf(reservation.session);
			const holders = (record.reserved.get(reservation.requestKey) ?? 0) - 1;
			if (holders > 0) record.reserved.set(reservation.requestKey, holders);
			else record.reserved.delete(reservation.requestKey);
			if (attemptId === null) return;
			bind(reservation.session, attemptId);
			if (reservation.requestKey !== null) record.settledKeys.add(reservation.requestKey);
		},
		bind,
		history(session: SimulatorSession): string[] {
			return session.attempts.slice(-limits.remembered).reverse();
		},
		requestKey(session: SimulatorSession, formKey: FormDataEntryValue | null): string | null {
			return typeof formKey === 'string' && formKey ? `${session.keyspace}_${formKey}` : null;
		},
	};
}

export type SimulatorSessions = ReturnType<typeof createSimulatorSessions>;
