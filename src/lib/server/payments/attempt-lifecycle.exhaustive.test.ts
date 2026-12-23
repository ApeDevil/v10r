import { describe, expect, it } from 'vitest';
import { ATTEMPT_TRANSITIONS, decideProviderEvent, isSettledStatus } from './attempt-lifecycle';
import type {
	EventDecision,
	PaymentAttempt,
	PaymentAttemptStatus,
	ProviderEvent,
	ProviderEventType,
	ProviderPaymentStatus,
	ReportedAmount,
} from './contract';

type Decide = (attempt: PaymentAttempt, event: ProviderEvent) => EventDecision;

const EVENT_TYPES = Object.keys({
	checkout_completed: true,
	checkout_async_payment_succeeded: true,
	checkout_async_payment_failed: true,
	checkout_expired: true,
} satisfies Record<ProviderEventType, true>) as ProviderEventType[];

const PAYMENT_STATUSES = Object.keys({
	paid: true,
	unpaid: true,
	no_payment_required: true,
} satisfies Record<ProviderPaymentStatus, true>) as ProviderPaymentStatus[];

const ATTEMPT_IDS = ['att-1', 'att-2', null];
const AMOUNTS: ReportedAmount[] = [
	{ cents: 1000, currency: 'eur' },
	{ cents: 100, currency: 'eur' },
	{ cents: null, currency: 'eur' },
	{ cents: 1000, currency: 'usd' },
	{ cents: 1000, currency: null },
];
const STATUSES = Object.keys(ATTEMPT_TRANSITIONS) as PaymentAttemptStatus[];

const EVENTS: ProviderEvent[] = EVENT_TYPES.flatMap((type) =>
	PAYMENT_STATUSES.flatMap((paymentStatus) =>
		ATTEMPT_IDS.flatMap((attemptId) =>
			AMOUNTS.map((amount) => ({
				provider: 'stripe-sandbox' as const,
				eventId: 'evt-1',
				type,
				sessionId: 'cs-1',
				attemptId,
				amount,
				paymentStatus,
				livemode: false,
			})),
		),
	),
);

function attemptIn(status: PaymentAttemptStatus): PaymentAttempt {
	return {
		id: 'att-1',
		ownerId: 'owner-a',
		purpose: 'contribution',
		amount: { cents: 1000, currency: 'eur' },
		status,
		provider: 'stripe-sandbox',
		requestKey: null,
		providerSessionId: 'cs-1',
		checkoutUrl: null,
		failureReason: null,
		createdAt: new Date(0),
		settledAt: null,
	};
}

const isAboutThisAttempt = (event: ProviderEvent) =>
	event.attemptId !== 'att-2' && event.amount.cents === 1000 && event.amount.currency === 'eur';

const reportsPayment = (event: ProviderEvent) =>
	event.paymentStatus === 'paid' &&
	(event.type === 'checkout_completed' || event.type === 'checkout_async_payment_succeeded');

function explore(decide: Decide) {
	const violations = new Set<string>();
	const reached = new Set<PaymentAttemptStatus>(['open']);
	const queue: PaymentAttemptStatus[] = ['open'];
	let decisions = 0;
	for (const status of queue) {
		for (const event of EVENTS) {
			decisions++;
			const decision = decide(attemptIn(status), event);
			const moves = decision.kind === 'transition';
			const paid = isAboutThisAttempt(event) && reportsPayment(event);
			if (!isAboutThisAttempt(event) && decision.kind !== 'mismatch') violations.add('foreign event accepted');
			if (moves && isSettledStatus(status)) violations.add('settled attempt moved');
			if (moves && decision.from !== status) violations.add('transition from another status');
			if (moves && decision.to === 'paid' && !paid) violations.add('paid without a payment');
			if (paid && !isSettledStatus(status) && !(moves && decision.to === 'paid')) violations.add('payment lost');
			if (paid && (status === 'failed' || status === 'expired') && decision.kind !== 'conflict')
				violations.add('late payment hidden');
			if (moves && !reached.has(decision.to)) {
				reached.add(decision.to);
				queue.push(decision.to);
			}
		}
	}
	return { violations: [...violations].sort(), reached: [...reached].sort(), decisions };
}

describe('attempt lifecycle, every status against every event', () => {
	it('holds each payment property in every reachable status', () => {
		const result = explore(decideProviderEvent);
		expect(result.violations).toEqual([]);
		expect(result.reached).toEqual([...STATUSES].sort());
		expect(result.decisions).toBe(STATUSES.length * EVENTS.length);
		expect(EVENTS).toHaveLength(180);
	});

	const DEFECTS: [string, Decide, string[]][] = [
		[
			'reopening an expired attempt for a late payment',
			(attempt, event) => {
				const decision = decideProviderEvent(attempt, event);
				return decision.kind === 'conflict' ? { kind: 'transition', from: attempt.status, to: 'paid' } : decision;
			},
			['late payment hidden', 'settled attempt moved'],
		],
		[
			'trusting the event amount',
			(attempt, event) => decideProviderEvent(attempt, { ...event, amount: attempt.amount }),
			['foreign event accepted', 'paid without a payment'],
		],
		[
			'treating a completed checkout as paid',
			(attempt, event) =>
				decideProviderEvent(attempt, event.type === 'checkout_completed' ? { ...event, paymentStatus: 'paid' } : event),
			['paid without a payment'],
		],
		[
			'dropping a payment that arrives while processing',
			(attempt, event) =>
				attempt.status === 'processing' && isAboutThisAttempt(event) && reportsPayment(event)
					? { kind: 'unchanged', reason: 'transition_not_allowed' }
					: decideProviderEvent(attempt, event),
			['payment lost'],
		],
	];

	it.each(DEFECTS)('finds the planted defect: %s', (_name, decide, violations) => {
		expect(explore(decide).violations).toEqual(violations);
	});
});
