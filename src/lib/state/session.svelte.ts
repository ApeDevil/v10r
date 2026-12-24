import { getContext, setContext } from 'svelte';
import { browser } from '$app/env';

const SESSION_CTX = Symbol('session');

type SessionStatus = 'valid' | 'warning' | 'expired' | 'revoked';

export type Session = {
	expiresAt: Date | string;
	user: { id: string; email: string; name?: string | null; image?: string | null };
} | null;

type SessionState = {
	status: SessionStatus;
	expiresAt: Date | null;
	user: NonNullable<Session>['user'] | null;
	timeRemaining: number; // seconds
	warningDismissed: boolean;
};

export function createSessionState(initialSession: Session | null) {
	const expiresAt = initialSession?.expiresAt ? new Date(initialSession.expiresAt) : null;

	const state = $state<SessionState>({
		status: 'valid',
		expiresAt,
		user: initialSession?.user ?? null,
		timeRemaining: expiresAt ? Math.floor((expiresAt.getTime() - Date.now()) / 1000) : 0,
		warningDismissed: false,
	});

	let intervalId: ReturnType<typeof setInterval> | null = null;

	function startTimer() {
		if (!state.expiresAt) return;
		// Never on the server. This state is constructed during SSR too, and a
		// server-side setInterval has no unmount to clear it — every authenticated
		// render leaked a 1s timer for the life of the process.
		if (!browser) return;
		// Idempotent: `refresh()` calls this again on every session update, so the
		// live handle must be cleared or each call stacks another interval.
		stopTimer();

		intervalId = setInterval(() => {
			if (!state.expiresAt) {
				stopTimer();
				return;
			}

			const now = Date.now();
			const remaining = Math.floor((state.expiresAt.getTime() - now) / 1000);

			state.timeRemaining = Math.max(0, remaining);

			if (remaining <= 0) {
				state.status = 'expired';
				stopTimer();
			} else if (remaining <= 300 && !state.warningDismissed) {
				state.status = 'warning';
			} else if (state.status === 'warning' && remaining > 300) {
				state.status = 'valid';
			}
		}, 1000);
	}

	function stopTimer() {
		if (intervalId) {
			clearInterval(intervalId);
			intervalId = null;
		}
	}

	if (expiresAt) {
		startTimer();
	}

	return {
		get status() {
			return state.status;
		},

		get user() {
			return state.user;
		},

		get timeRemaining() {
			return state.timeRemaining;
		},

		get warningDismissed() {
			return state.warningDismissed;
		},

		dismissWarning() {
			state.warningDismissed = true;
			if (state.timeRemaining > 300) {
				state.status = 'valid';
			}
		},

		updateSession(session: Session | null) {
			stopTimer();
			state.user = session?.user ?? null;

			if (!session) {
				state.status = 'revoked';
				state.expiresAt = null;
				state.timeRemaining = 0;
				return;
			}

			const newExpiresAt = new Date(session.expiresAt);
			state.expiresAt = newExpiresAt;
			state.timeRemaining = Math.floor((newExpiresAt.getTime() - Date.now()) / 1000);
			state.status = 'valid';
			state.warningDismissed = false;

			startTimer();
		},

		markExpired() {
			state.status = 'expired';
			state.timeRemaining = 0;
			stopTimer();
		},

		destroy() {
			stopTimer();
		},
	};
}

/**
 * Call this in root layout or AppShell.
 */
export function setSessionContext(session: Session | null) {
	const sessionState = createSessionState(session);
	setContext(SESSION_CTX, sessionState);
	return sessionState;
}

export function getSession() {
	return getContext<ReturnType<typeof createSessionState>>(SESSION_CTX);
}
