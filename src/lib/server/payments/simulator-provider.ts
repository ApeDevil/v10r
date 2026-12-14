import type {
	EventRecording,
	PaymentAttempt,
	PaymentProvider,
	PaymentStore,
	ProviderEvent,
	ProviderEventType,
} from './contract';
import { readAttempt, recordProviderEvent } from './contribution';

const SESSION_PREFIX = 'sim_cs_';
const SESSION_ID = /^sim_cs_[A-Za-z0-9_-]{1,128}$/;

export type SimulatedCheckoutOutcome = 'pay' | 'decline' | 'cancel';

export type SimulatedCheckoutResult =
	| { kind: 'recorded'; recording: EventRecording }
	| { kind: 'declined'; attempt: PaymentAttempt }
	| { kind: 'not_open'; attempt: PaymentAttempt };

export function createSimulatorProvider(checkoutPath: string): PaymentProvider {
	return {
		id: 'simulator',
		async startCheckout(request) {
			const sessionId = `${SESSION_PREFIX}${request.idempotencyKey}`;
			return { ok: true, sessionId, checkoutUrl: `${checkoutPath}/${sessionId}` };
		},
	};
}

export async function findSimulatedCheckout(store: PaymentStore, sessionId: string): Promise<PaymentAttempt | null> {
	if (!SESSION_ID.test(sessionId)) return null;
	const attempt = await readAttempt(store, sessionId.slice(SESSION_PREFIX.length));
	if (attempt?.provider !== 'simulator' || attempt.providerSessionId !== sessionId) return null;
	return attempt;
}

export function simulatedProviderEvent(attempt: PaymentAttempt, type: ProviderEventType): ProviderEvent | null {
	const sessionId = attempt.providerSessionId;
	if (attempt.provider !== 'simulator' || !sessionId) return null;
	return {
		provider: 'simulator',
		eventId: `sim_evt_${sessionId}_${type}`,
		type,
		sessionId,
		attemptId: attempt.id,
		amount: attempt.amount,
		paymentStatus: type === 'checkout_completed' ? 'paid' : 'unpaid',
		livemode: false,
	};
}

async function deliver(store: PaymentStore, attempt: PaymentAttempt, type: ProviderEventType) {
	const event = simulatedProviderEvent(attempt, type);
	if (!event) return { kind: 'not_open' as const, attempt };
	return { kind: 'recorded' as const, recording: await recordProviderEvent(store, event) };
}

export async function settleSimulatedCheckout(
	store: PaymentStore,
	attempt: PaymentAttempt,
	outcome: SimulatedCheckoutOutcome,
): Promise<SimulatedCheckoutResult> {
	if (attempt.status !== 'open') return { kind: 'not_open', attempt };
	if (outcome === 'decline') return { kind: 'declined', attempt };
	return deliver(store, attempt, outcome === 'pay' ? 'checkout_completed' : 'checkout_expired');
}

export async function redeliverSimulatedEvent(
	store: PaymentStore,
	attempt: PaymentAttempt,
): Promise<SimulatedCheckoutResult> {
	if (attempt.status === 'paid') return deliver(store, attempt, 'checkout_completed');
	if (attempt.status === 'expired') return deliver(store, attempt, 'checkout_expired');
	return { kind: 'not_open', attempt };
}

export async function expireSimulatedCheckout(store: PaymentStore, attemptId: string): Promise<void> {
	const attempt = await readAttempt(store, attemptId);
	if (attempt?.provider === 'simulator' && attempt.status === 'open') await deliver(store, attempt, 'checkout_expired');
}
