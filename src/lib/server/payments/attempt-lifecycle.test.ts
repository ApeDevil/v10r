import { describe, expect, it } from 'vitest';
import { ATTEMPT_TRANSITIONS, canTransition, decideProviderEvent, isSettledStatus } from './attempt-lifecycle';
import type { PaymentAttempt, PaymentAttemptStatus, ProviderEvent } from './contract';

function attempt(status: PaymentAttemptStatus): PaymentAttempt {
	return {
		id: 'att-1',
		ownerId: 'owner-a',
		purpose: 'contribution',
		amount: { cents: 1000, currency: 'eur' },
		status,
		provider: 'stripe-sandbox',
		requestKey: null,
		providerSessionId: 'cs-1',
		checkoutUrl: 'https://checkout.invalid/cs-1',
		failureReason: null,
		createdAt: new Date(0),
		settledAt: null,
	};
}

function event(overrides: Partial<ProviderEvent> = {}): ProviderEvent {
	return {
		provider: 'stripe-sandbox',
		eventId: 'evt-1',
		type: 'checkout_completed',
		sessionId: 'cs-1',
		attemptId: 'att-1',
		amount: { cents: 1000, currency: 'eur' },
		paymentStatus: 'paid',
		livemode: false,
		...overrides,
	};
}

describe('attempt lifecycle', () => {
	it('has three terminal statuses that never move', () => {
		expect((Object.keys(ATTEMPT_TRANSITIONS) as PaymentAttemptStatus[]).filter(isSettledStatus)).toEqual([
			'paid',
			'failed',
			'expired',
		]);
	});

	it('never reopens an attempt', () => {
		for (const from of Object.keys(ATTEMPT_TRANSITIONS) as PaymentAttemptStatus[]) {
			expect(canTransition(from, 'open')).toBe(false);
		}
	});

	it.each([
		['open', event(), 'paid'],
		['open', event({ paymentStatus: 'unpaid' }), 'processing'],
		['processing', event({ type: 'checkout_async_payment_succeeded' }), 'paid'],
		['processing', event({ type: 'checkout_async_payment_failed', paymentStatus: 'unpaid' }), 'failed'],
		['open', event({ type: 'checkout_async_payment_succeeded' }), 'paid'],
		['open', event({ type: 'checkout_expired', paymentStatus: 'unpaid' }), 'expired'],
	] as const)('moves %s to %s on a matching event', (from, incoming, to) => {
		expect(decideProviderEvent(attempt(from), incoming)).toEqual({ kind: 'transition', from, to });
	});

	it('leaves a paid attempt alone whatever arrives after', () => {
		expect(decideProviderEvent(attempt('paid'), event())).toEqual({ kind: 'unchanged', reason: 'already_in_status' });
		for (const type of ['checkout_async_payment_failed', 'checkout_expired'] as const) {
			expect(decideProviderEvent(attempt('paid'), event({ type, paymentStatus: 'unpaid' }))).toEqual({
				kind: 'unchanged',
				reason: 'transition_not_allowed',
			});
		}
		expect(decideProviderEvent(attempt('paid'), event({ paymentStatus: 'unpaid' }))).toEqual({
			kind: 'unchanged',
			reason: 'transition_not_allowed',
		});
	});

	it('reports a payment for an attempt that already expired or failed as a conflict, never a credit', () => {
		expect(decideProviderEvent(attempt('expired'), event())).toEqual({
			kind: 'conflict',
			reason: 'paid_after_terminal',
		});
		expect(decideProviderEvent(attempt('failed'), event())).toEqual({
			kind: 'conflict',
			reason: 'paid_after_terminal',
		});
	});

	it('refuses an event that does not match the attempt it names', () => {
		expect(decideProviderEvent(attempt('open'), event({ attemptId: 'att-2' }))).toEqual({
			kind: 'mismatch',
			reason: 'attempt_id',
		});
		expect(decideProviderEvent(attempt('open'), event({ amount: { cents: 100, currency: 'eur' } }))).toEqual({
			kind: 'mismatch',
			reason: 'amount',
		});
		expect(decideProviderEvent(attempt('open'), event({ amount: { cents: 1000, currency: 'usd' as 'eur' } }))).toEqual({
			kind: 'mismatch',
			reason: 'currency',
		});
		expect(decideProviderEvent(attempt('open'), event({ paymentStatus: 'no_payment_required' }))).toEqual({
			kind: 'mismatch',
			reason: 'payment_status',
		});
		expect(
			decideProviderEvent(
				attempt('processing'),
				event({ type: 'checkout_async_payment_succeeded', paymentStatus: 'unpaid' }),
			),
		).toEqual({ kind: 'mismatch', reason: 'payment_status' });
	});

	it('names an event for a session it does not know', () => {
		expect(decideProviderEvent(null, event())).toEqual({ kind: 'unknown_session' });
	});
});
