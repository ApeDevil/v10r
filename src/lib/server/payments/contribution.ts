import { type AmountRefusal, parseContributionAmount } from './amount';
import { decideProviderEvent } from './attempt-lifecycle';
import type {
	AttemptLimit,
	EventRecording,
	PaymentAttempt,
	PaymentProvider,
	PaymentStore,
	ProviderEvent,
} from './contract';

export interface ContributionDependencies {
	store: PaymentStore;
	provider: PaymentProvider;
	attemptLimit: AttemptLimit;
	newAttemptId?: () => string;
}

export interface ContributionRequest {
	ownerId: string;
	cents: unknown;
	currency?: unknown;
	requestKey?: string | null;
}

export type ContributionStart =
	| { kind: 'redirect'; attemptId: string; checkoutUrl: string }
	| { kind: 'invalid_amount'; refusal: AmountRefusal }
	| { kind: 'invalid_request_key' }
	| { kind: 'request_key_conflict' }
	| { kind: 'attempt_limit_reached' }
	| { kind: 'not_open'; attempt: PaymentAttempt }
	| { kind: 'start_failed'; attemptId: string }
	| { kind: 'start_unconfirmed'; attemptId: string }
	| { kind: 'binding_conflict'; attemptId: string };

const REQUEST_KEY = /^[A-Za-z0-9_-]{8,128}$/;

export async function startContribution(
	{ store, provider, attemptLimit, newAttemptId = () => crypto.randomUUID() }: ContributionDependencies,
	request: ContributionRequest,
): Promise<ContributionStart> {
	const parsed = parseContributionAmount(request.cents, request.currency);
	if (!parsed.ok) return { kind: 'invalid_amount', refusal: parsed.refusal };
	const requestKey = request.requestKey ?? null;
	if (requestKey !== null && !REQUEST_KEY.test(requestKey)) return { kind: 'invalid_request_key' };

	const creation = await store.createAttempt(
		{
			id: newAttemptId(),
			ownerId: request.ownerId,
			purpose: 'contribution',
			amount: parsed.amount,
			provider: provider.id,
			requestKey,
		},
		attemptLimit,
	);
	if (creation.kind === 'request_key_conflict') return { kind: 'request_key_conflict' };
	if (creation.kind === 'attempt_limit_reached') return { kind: 'attempt_limit_reached' };

	const attempt = creation.attempt;
	if (attempt.status !== 'open') return { kind: 'not_open', attempt };
	if (attempt.providerSessionId && attempt.checkoutUrl) {
		return { kind: 'redirect', attemptId: attempt.id, checkoutUrl: attempt.checkoutUrl };
	}

	const start = await provider
		.startCheckout({
			attemptId: attempt.id,
			purpose: attempt.purpose,
			amount: attempt.amount,
			idempotencyKey: attempt.id,
		})
		.catch((error: unknown) => ({
			ok: false as const,
			delivery: 'possibly_sent' as const,
			reason: error instanceof Error ? error.message : 'provider error',
		}));

	if (!start.ok) {
		if (start.delivery === 'possibly_sent') return { kind: 'start_unconfirmed', attemptId: attempt.id };
		await store.transitionAttempt({
			attemptId: attempt.id,
			from: ['open'],
			to: 'failed',
			failureReason: 'start_refused',
		});
		return { kind: 'start_failed', attemptId: attempt.id };
	}

	const binding = await store.bindCheckout(attempt.id, start.sessionId, start.checkoutUrl);
	if (binding.kind === 'conflict') return { kind: 'binding_conflict', attemptId: attempt.id };
	return { kind: 'redirect', attemptId: attempt.id, checkoutUrl: start.checkoutUrl };
}

export async function recordProviderEvent(store: PaymentStore, event: ProviderEvent): Promise<EventRecording> {
	if (event.livemode) return { outcome: 'refused_live' };
	return store.recordEvent(event, (attempt) => decideProviderEvent(attempt, event));
}

export async function expireAttempt(store: PaymentStore, attemptId: string): Promise<PaymentAttempt | null> {
	return store.transitionAttempt({ attemptId, from: ['open'], to: 'expired' });
}

export function readAttempt(store: PaymentStore, attemptId: string): Promise<PaymentAttempt | null> {
	return store.findAttempt(attemptId);
}

export async function readOwnedAttempt(
	store: PaymentStore,
	ownerId: string,
	attemptId: string,
): Promise<PaymentAttempt | null> {
	const attempt = await store.findAttempt(attemptId);
	return attempt?.ownerId === ownerId ? attempt : null;
}
