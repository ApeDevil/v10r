import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createStripeSandboxProvider, readStripeSandboxDelivery } from './stripe.adapter';
import { checkoutEventBody, FIXTURE_SECRET_KEY, FIXTURE_WEBHOOK_SECRET, signFixture } from './stripe-event.fixtures';

const network = vi.fn(() => Promise.reject(new Error('fixture tests must not reach the network')));

beforeEach(() => {
	network.mockClear();
	vi.stubGlobal('fetch', network);
});

afterEach(() => {
	expect(network).not.toHaveBeenCalled();
	vi.unstubAllGlobals();
});

const request = {
	attemptId: 'b6f1c7a4-6c1e-4d55-9a0e-1f3c2b7d9e01',
	purpose: 'contribution' as const,
	amount: { cents: 1000, currency: 'eur' as const },
	idempotencyKey: 'b6f1c7a4-6c1e-4d55-9a0e-1f3c2b7d9e01',
};

function stripeAnswer(status: number, body: unknown) {
	const calls: { url: string; init: RequestInit }[] = [];
	const transport = (async (url: string, init: RequestInit) => {
		calls.push({ url, init });
		return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
	}) as unknown as typeof fetch;
	return { transport, calls };
}

function provider(transport: typeof fetch) {
	return createStripeSandboxProvider({
		secretKey: FIXTURE_SECRET_KEY,
		returnUrl: (attemptId) => `https://sandbox.example.dev/admin/payments?attempt=${attemptId}`,
		fetch: transport,
	});
}

describe('Stripe sandbox provider', () => {
	it('refuses to exist with anything but a test key', () => {
		for (const secretKey of [
			'',
			`sk_live_${'a'.repeat(24)}`,
			`rk_live_${'a'.repeat(24)}`,
			`pk_test_${'a'.repeat(24)}`,
		]) {
			expect(() => createStripeSandboxProvider({ secretKey, returnUrl: () => '/' })).toThrow(/sk_test_ or rk_test_/);
		}
	});

	it('creates a hosted Checkout Session bound to the attempt, amount and idempotency key', async () => {
		const { transport, calls } = stripeAnswer(200, {
			id: 'cs_test_fixture',
			object: 'checkout.session',
			livemode: false,
			url: 'https://checkout.stripe.com/c/pay/cs_test_fixture',
		});
		expect(await provider(transport).startCheckout(request)).toEqual({
			ok: true,
			sessionId: 'cs_test_fixture',
			checkoutUrl: 'https://checkout.stripe.com/c/pay/cs_test_fixture',
		});
		expect(calls).toHaveLength(1);
		const [call] = calls;
		expect(call?.url).toBe('https://api.stripe.com/v1/checkout/sessions');
		const headers = new Headers(call?.init.headers);
		expect(headers.get('idempotency-key')).toBe(request.idempotencyKey);
		const form = new URLSearchParams(String(call?.init.body));
		expect(Object.fromEntries(form)).toMatchObject({
			mode: 'payment',
			client_reference_id: request.attemptId,
			'metadata[attempt_id]': request.attemptId,
			'line_items[0][price_data][currency]': 'eur',
			'line_items[0][price_data][unit_amount]': '1000',
			'line_items[0][quantity]': '1',
			success_url: `https://sandbox.example.dev/admin/payments?attempt=${request.attemptId}`,
		});
	});

	it('reports a refused request as not sent, so the attempt fails and a retry is a new attempt', async () => {
		const { transport } = stripeAnswer(400, { error: { type: 'invalid_request_error', message: 'bad' } });
		expect(await provider(transport).startCheckout(request)).toMatchObject({ ok: false, delivery: 'not_sent' });
	});

	it('reports a server error or a lost connection as possibly sent, so the keyed retry reuses the idempotency key', async () => {
		const { transport } = stripeAnswer(500, { error: { type: 'api_error', message: 'down' } });
		expect(await provider(transport).startCheckout(request)).toMatchObject({ ok: false, delivery: 'possibly_sent' });
		const lost = (() => Promise.reject(new TypeError('socket hang up'))) as unknown as typeof fetch;
		expect(await provider(lost).startCheckout(request)).toMatchObject({ ok: false, delivery: 'possibly_sent' });
	});

	it('refuses a session that came back in live mode', async () => {
		const { transport } = stripeAnswer(200, { id: 'cs_live_x', object: 'checkout.session', livemode: true, url: 'x' });
		expect(await provider(transport).startCheckout(request)).toMatchObject({ ok: false, delivery: 'not_sent' });
	});
});

describe('reading a Stripe sandbox delivery', () => {
	const fixture = { sessionId: 'cs_test_fixture', attemptId: request.attemptId };

	it('turns a signed checkout event into a provider-neutral event', async () => {
		const body = checkoutEventBody(fixture);
		expect(await readStripeSandboxDelivery(body, await signFixture(body), FIXTURE_WEBHOOK_SECRET)).toEqual({
			kind: 'event',
			event: {
				provider: 'stripe-sandbox',
				eventId: 'evt_cs_test_fixture_checkout.session.completed',
				type: 'checkout_completed',
				sessionId: 'cs_test_fixture',
				attemptId: request.attemptId,
				amount: { cents: 1000, currency: 'eur' },
				paymentStatus: 'paid',
				livemode: false,
			},
		});
	});

	it('refuses a missing, forged or stale signature and a tampered body', async () => {
		const body = checkoutEventBody(fixture);
		const signature = await signFixture(body);
		const forged = await signFixture(body, { secret: `whsec_${'other'.repeat(6)}` });
		const stale = await signFixture(body, { timestamp: Math.floor(Date.now() / 1000) - 600 });
		const tampered = body.replace('"amount_total":1000', '"amount_total":1');
		for (const [payload, header] of [
			[body, null],
			[body, ''],
			[body, forged],
			[body, stale],
			[tampered, signature],
		] as const) {
			expect(await readStripeSandboxDelivery(payload, header, FIXTURE_WEBHOOK_SECRET)).toEqual({
				kind: 'invalid_signature',
			});
		}
	});

	it('refuses live events, whether the event or its session says live', async () => {
		for (const live of [{ livemode: true }, { sessionLivemode: true }]) {
			const body = checkoutEventBody({ ...fixture, ...live });
			expect(await readStripeSandboxDelivery(body, await signFixture(body), FIXTURE_WEBHOOK_SECRET)).toEqual({
				kind: 'live',
			});
		}
	});

	it('ignores events outside hosted Checkout payments', async () => {
		for (const extra of [{ type: 'payment_intent.succeeded' }, { mode: 'subscription' }]) {
			const body = checkoutEventBody({ ...fixture, ...extra });
			expect(await readStripeSandboxDelivery(body, await signFixture(body), FIXTURE_WEBHOOK_SECRET)).toMatchObject({
				kind: 'ignored',
			});
		}
	});

	it('passes a missing amount or a foreign currency on unchanged, for the core to refuse', async () => {
		const body = checkoutEventBody({ ...fixture, amountTotal: null, currency: 'usd', paymentStatus: 'surprise' });
		const delivery = await readStripeSandboxDelivery(body, await signFixture(body), FIXTURE_WEBHOOK_SECRET);
		expect(delivery).toMatchObject({
			kind: 'event',
			event: { amount: { cents: null, currency: 'usd' }, paymentStatus: 'unpaid' },
		});
	});
});
