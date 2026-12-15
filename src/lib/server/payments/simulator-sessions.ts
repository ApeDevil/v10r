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

export type SimulatorAdmission =
	| { admitted: true }
	| { admitted: false; reason: 'session_allowance_spent' | 'allowance_spent' };

interface SessionRecord {
	keyspace: string;
	attempts: string[];
}

const TOKEN = /^[A-Za-z0-9_-]{43}$/;

function randomToken(bytes: number): string {
	return Buffer.from(crypto.getRandomValues(new Uint8Array(bytes))).toString('base64url');
}

export function createSimulatorSessions(limits: SimulatorSessionLimits) {
	const sessions = new Map<string, SessionRecord>();
	let attemptsStarted = 0;

	function verify(token: string | undefined): SimulatorSession | null {
		if (!token || !TOKEN.test(token)) return null;
		return sessions.get(token) ?? null;
	}

	function issue(): { token: string; session: SimulatorSession } {
		const token = randomToken(32);
		const record: SessionRecord = { keyspace: randomToken(12), attempts: [] };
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
		admit(session: SimulatorSession): SimulatorAdmission {
			if (attemptsStarted >= limits.attemptsPerProcess) return { admitted: false, reason: 'allowance_spent' };
			if (session.attempts.length >= limits.attemptsPerSession) {
				return { admitted: false, reason: 'session_allowance_spent' };
			}
			attemptsStarted += 1;
			return { admitted: true };
		},
		bind(session: SimulatorSession, attemptId: string) {
			const record = recordOf(session);
			if (!record.attempts.includes(attemptId)) record.attempts.push(attemptId);
		},
		history(session: SimulatorSession): string[] {
			return session.attempts.slice(-limits.remembered).reverse();
		},
		requestKey(session: SimulatorSession, formKey: FormDataEntryValue | null): string | null {
			return typeof formKey === 'string' && formKey ? `${session.keyspace}_${formKey}` : null;
		},
	};
}

export type SimulatorSessions = ReturnType<typeof createSimulatorSessions>;
