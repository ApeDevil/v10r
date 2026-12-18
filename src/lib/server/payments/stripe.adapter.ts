import Stripe from 'stripe';
import type {
	CheckoutStart,
	PaymentProvider,
	ProviderEvent,
	ProviderEventType,
	ProviderPaymentStatus,
} from './contract';
import { isStripeSandboxKey } from './stripe-sandbox';

export interface StripeSandboxProviderOptions {
	secretKey: string;
	returnUrl: (attemptId: string) => string;
	fetch?: typeof fetch;
}

export type StripeSandboxDelivery =
	| { kind: 'event'; event: ProviderEvent }
	| { kind: 'ignored'; type: string }
	| { kind: 'invalid_signature' }
	| { kind: 'live' };

const STRIPE_CALL_TIMEOUT_MS = 10_000;
const REFUSED_BEFORE_CREATION = new Set([400, 401, 402, 403, 404]);

const EVENT_TYPES: Readonly<Record<string, ProviderEventType>> = {
	'checkout.session.completed': 'checkout_completed',
	'checkout.session.async_payment_succeeded': 'checkout_async_payment_succeeded',
	'checkout.session.async_payment_failed': 'checkout_async_payment_failed',
	'checkout.session.expired': 'checkout_expired',
};

const PAYMENT_STATUSES: ReadonlySet<string> = new Set<ProviderPaymentStatus>(['paid', 'unpaid', 'no_payment_required']);

function startRefusal(error: unknown): CheckoutStart {
	const status = error instanceof Stripe.errors.StripeError ? error.statusCode : undefined;
	const reason = error instanceof Stripe.errors.StripeError ? error.type : 'provider error';
	const delivery = status !== undefined && REFUSED_BEFORE_CREATION.has(status) ? 'not_sent' : 'possibly_sent';
	return { ok: false, delivery, reason };
}

export function createStripeSandboxProvider({
	secretKey,
	returnUrl,
	fetch: transport,
}: StripeSandboxProviderOptions): PaymentProvider {
	if (!isStripeSandboxKey(secretKey))
		throw new Error('The Stripe sandbox provider takes only a sk_test_ or rk_test_ key');
	const stripe = new Stripe(secretKey, {
		timeout: STRIPE_CALL_TIMEOUT_MS,
		maxNetworkRetries: 0,
		telemetry: false,
		...(transport ? { httpClient: Stripe.createFetchHttpClient(transport) } : {}),
	});

	return {
		id: 'stripe-sandbox',
		async startCheckout(request): Promise<CheckoutStart> {
			const back = returnUrl(request.attemptId);
			let session: Stripe.Checkout.Session;
			try {
				session = await stripe.checkout.sessions.create(
					{
						mode: 'payment',
						line_items: [
							{
								quantity: 1,
								price_data: {
									currency: request.amount.currency,
									unit_amount: request.amount.cents,
									product_data: { name: 'Velociraptor sandbox test contribution' },
								},
							},
						],
						client_reference_id: request.attemptId,
						metadata: { attempt_id: request.attemptId, purpose: request.purpose },
						success_url: back,
						cancel_url: back,
					},
					{ idempotencyKey: request.idempotencyKey },
				);
			} catch (error) {
				return startRefusal(error);
			}
			if (session.livemode) return { ok: false, delivery: 'not_sent', reason: 'live_session_refused' };
			if (!session.url) return { ok: false, delivery: 'possibly_sent', reason: 'session_without_url' };
			return { ok: true, sessionId: session.id, checkoutUrl: session.url };
		},
	};
}

export function providerEventOf(event: Stripe.Event): StripeSandboxDelivery {
	if (event.livemode) return { kind: 'live' };
	const type = EVENT_TYPES[event.type];
	if (!type) return { kind: 'ignored', type: event.type };
	const session = event.data.object as Stripe.Checkout.Session;
	if (session.livemode) return { kind: 'live' };
	if (session.mode !== 'payment') return { kind: 'ignored', type: event.type };
	const paymentStatus = PAYMENT_STATUSES.has(session.payment_status)
		? (session.payment_status as ProviderPaymentStatus)
		: 'unpaid';
	return {
		kind: 'event',
		event: {
			provider: 'stripe-sandbox',
			eventId: event.id,
			type,
			sessionId: session.id,
			attemptId: session.client_reference_id ?? null,
			amount: { cents: session.amount_total ?? null, currency: session.currency ?? null },
			paymentStatus,
			livemode: false,
		},
	};
}

export async function readStripeSandboxDelivery(
	rawBody: string,
	signature: string | null,
	webhookSecret: string,
): Promise<StripeSandboxDelivery> {
	if (!signature) return { kind: 'invalid_signature' };
	let event: Stripe.Event;
	try {
		event = await Stripe.webhooks.constructEventAsync(rawBody, signature, webhookSecret);
	} catch {
		return { kind: 'invalid_signature' };
	}
	return providerEventOf(event);
}
