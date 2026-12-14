import { sameAmount } from './amount';
import type { EventDecision, PaymentAttempt, PaymentAttemptStatus, ProviderEvent } from './contract';

export const ATTEMPT_TRANSITIONS: Readonly<Record<PaymentAttemptStatus, readonly PaymentAttemptStatus[]>> = {
	open: ['processing', 'paid', 'failed', 'expired'],
	processing: ['paid', 'failed'],
	paid: [],
	failed: [],
	expired: [],
};

export function isSettledStatus(status: PaymentAttemptStatus): boolean {
	return ATTEMPT_TRANSITIONS[status].length === 0;
}

export function canTransition(from: PaymentAttemptStatus, to: PaymentAttemptStatus): boolean {
	return ATTEMPT_TRANSITIONS[from].includes(to);
}

type EventTarget = { to: PaymentAttemptStatus } | { mismatch: 'payment_status' };

function targetOf(event: ProviderEvent): EventTarget {
	switch (event.type) {
		case 'checkout_completed':
			if (event.paymentStatus === 'paid') return { to: 'paid' };
			if (event.paymentStatus === 'unpaid') return { to: 'processing' };
			return { mismatch: 'payment_status' };
		case 'checkout_async_payment_succeeded':
			return event.paymentStatus === 'paid' ? { to: 'paid' } : { mismatch: 'payment_status' };
		case 'checkout_async_payment_failed':
			return { to: 'failed' };
		case 'checkout_expired':
			return { to: 'expired' };
	}
}

export function decideProviderEvent(attempt: PaymentAttempt | null, event: ProviderEvent): EventDecision {
	if (!attempt) return { kind: 'unknown_session' };
	if (event.attemptId !== null && event.attemptId !== attempt.id) return { kind: 'mismatch', reason: 'attempt_id' };
	if (event.amount.currency !== attempt.amount.currency) return { kind: 'mismatch', reason: 'currency' };
	if (!sameAmount(event.amount, attempt.amount)) return { kind: 'mismatch', reason: 'amount' };

	const target = targetOf(event);
	if ('mismatch' in target) return { kind: 'mismatch', reason: target.mismatch };

	if (attempt.status === target.to) return { kind: 'unchanged', reason: 'already_in_status' };
	if (canTransition(attempt.status, target.to)) return { kind: 'transition', from: attempt.status, to: target.to };
	if (target.to === 'paid' && attempt.status !== 'paid') return { kind: 'conflict', reason: 'paid_after_terminal' };
	return { kind: 'unchanged', reason: 'transition_not_allowed' };
}
