export type PaymentCurrency = 'eur';

export type PaymentPurpose = 'contribution';

export interface PaymentAmount {
	cents: number;
	currency: PaymentCurrency;
}

export type PaymentAttemptStatus = 'open' | 'processing' | 'paid' | 'failed' | 'expired';

export type PaymentProviderId = 'stripe-sandbox';

export interface PaymentAttempt {
	id: string;
	ownerId: string;
	purpose: PaymentPurpose;
	amount: PaymentAmount;
	status: PaymentAttemptStatus;
	provider: PaymentProviderId;
	requestKey: string | null;
	providerSessionId: string | null;
	checkoutUrl: string | null;
	failureReason: string | null;
	createdAt: Date;
	settledAt: Date | null;
}

export interface CheckoutRequest {
	attemptId: string;
	purpose: PaymentPurpose;
	amount: PaymentAmount;
	idempotencyKey: string;
}

export type CheckoutStart =
	| { ok: true; sessionId: string; checkoutUrl: string }
	| { ok: false; delivery: 'not_sent' | 'possibly_sent'; reason: string };

export interface PaymentProvider {
	id: PaymentProviderId;
	startCheckout(request: CheckoutRequest): Promise<CheckoutStart>;
}

export type ProviderEventType =
	| 'checkout_completed'
	| 'checkout_async_payment_succeeded'
	| 'checkout_async_payment_failed'
	| 'checkout_expired';

export type ProviderPaymentStatus = 'paid' | 'unpaid' | 'no_payment_required';

export interface ReportedAmount {
	cents: number | null;
	currency: string | null;
}

export interface ProviderEvent {
	provider: PaymentProviderId;
	eventId: string;
	type: ProviderEventType;
	sessionId: string;
	attemptId: string | null;
	amount: ReportedAmount;
	paymentStatus: ProviderPaymentStatus;
	livemode: boolean;
}

export type EventDecision =
	| { kind: 'transition'; from: PaymentAttemptStatus; to: PaymentAttemptStatus }
	| { kind: 'unchanged'; reason: 'already_in_status' | 'transition_not_allowed' }
	| { kind: 'conflict'; reason: 'paid_after_terminal' }
	| { kind: 'mismatch'; reason: 'attempt_id' | 'amount' | 'currency' | 'payment_status' }
	| { kind: 'unknown_session' };

export type EventOutcome = 'applied' | 'unchanged' | 'conflict' | 'mismatch' | 'unknown_session';

export type EventRecording =
	| { outcome: 'duplicate' }
	| { outcome: 'refused_live' }
	| { outcome: EventOutcome; attemptId: string | null; status: PaymentAttemptStatus | null; credited: boolean };

export interface NewPaymentAttempt {
	id: string;
	ownerId: string;
	purpose: PaymentPurpose;
	amount: PaymentAmount;
	provider: PaymentProviderId;
	requestKey: string | null;
}

export type AttemptCreation =
	| { kind: 'created'; attempt: PaymentAttempt }
	| { kind: 'existing'; attempt: PaymentAttempt }
	| { kind: 'request_key_conflict'; attempt: PaymentAttempt }
	| { kind: 'attempt_limit_reached' };

export interface AttemptLimit {
	attempts: number;
	windowSeconds: number;
}

export type CheckoutBinding =
	| { kind: 'bound'; attempt: PaymentAttempt }
	| { kind: 'conflict'; attempt: PaymentAttempt | null };

export interface AttemptTransition {
	attemptId: string;
	from: readonly PaymentAttemptStatus[];
	to: PaymentAttemptStatus;
	failureReason?: string;
}

export interface ContributionCredit {
	attemptId: string;
	amount: PaymentAmount;
	providerEventId: string;
	creditedAt: Date;
}

export interface PaymentStore {
	createAttempt(attempt: NewPaymentAttempt, attemptLimit: AttemptLimit): Promise<AttemptCreation>;
	findAttempt(attemptId: string): Promise<PaymentAttempt | null>;
	bindCheckout(attemptId: string, sessionId: string, checkoutUrl: string): Promise<CheckoutBinding>;
	transitionAttempt(transition: AttemptTransition): Promise<PaymentAttempt | null>;
	recordEvent(
		event: ProviderEvent,
		decide: (attempt: PaymentAttempt | null) => EventDecision,
	): Promise<Exclude<EventRecording, { outcome: 'refused_live' }>>;
	findCredit(attemptId: string): Promise<ContributionCredit | null>;
}
