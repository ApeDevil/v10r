import { createHmac } from 'node:crypto';

export const FIXTURE_WEBHOOK_SECRET = `whsec_${'fixture'.repeat(5)}`;
export const FIXTURE_SECRET_KEY = `sk_test_${'fixture'.repeat(4)}`;

export interface CheckoutSessionFixture {
	sessionId: string;
	attemptId: string | null;
	type?: string;
	eventId?: string;
	amountTotal?: number | null;
	currency?: string | null;
	paymentStatus?: string;
	livemode?: boolean;
	sessionLivemode?: boolean;
	mode?: string;
}

export function checkoutEventBody({
	sessionId,
	attemptId,
	type = 'checkout.session.completed',
	eventId = `evt_${sessionId}_${type}`,
	amountTotal = 1000,
	currency = 'eur',
	paymentStatus = 'paid',
	livemode = false,
	sessionLivemode = livemode,
	mode = 'payment',
}: CheckoutSessionFixture): string {
	return JSON.stringify({
		id: eventId,
		object: 'event',
		api_version: '2026-11-17.clover',
		created: Math.floor(Date.now() / 1000),
		livemode,
		type,
		data: {
			object: {
				id: sessionId,
				object: 'checkout.session',
				mode,
				client_reference_id: attemptId,
				metadata: attemptId ? { attempt_id: attemptId } : {},
				amount_total: amountTotal,
				currency,
				payment_status: paymentStatus,
				livemode: sessionLivemode,
			},
		},
	});
}

export function signFixture(
	payload: string,
	{
		secret = FIXTURE_WEBHOOK_SECRET,
		timestamp = Math.floor(Date.now() / 1000),
	}: { secret?: string; timestamp?: number } = {},
): string {
	const signature = createHmac('sha256', secret).update(`${timestamp}.${payload}`).digest('hex');
	return `t=${timestamp},v1=${signature}`;
}
