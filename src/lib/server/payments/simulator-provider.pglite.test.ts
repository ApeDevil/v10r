import { PGlite } from '@electric-sql/pglite';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PaymentAttempt, PaymentStore } from './contract';
import { readAttempt, recordProviderEvent, startContribution } from './contribution';
import {
	createSimulatorProvider,
	expireSimulatedCheckout,
	findSimulatedCheckout,
	redeliverSimulatedEvent,
	settleSimulatedCheckout,
	simulatedProviderEvent,
} from './simulator-provider';
import { createSqlPaymentStore, preparePaymentStore } from './sql-payment-store';

let client: PGlite;
let store: PaymentStore;
const outbound = vi.fn(() => Promise.reject(new Error('the simulator must not reach the network')));

beforeAll(async () => {
	client = new PGlite();
	await preparePaymentStore(client);
	store = createSqlPaymentStore(client);
});

afterAll(() => client.close());

beforeEach(async () => {
	await client.exec('TRUNCATE payments.contribution_credit, payments.provider_event, payments.payment_attempt CASCADE');
	outbound.mockClear();
	vi.stubGlobal('fetch', outbound);
	for (const name of Object.keys(process.env).filter((key) => key.startsWith('STRIPE'))) vi.stubEnv(name, '');
});

afterEach(() => {
	expect(outbound).not.toHaveBeenCalled();
	vi.unstubAllGlobals();
	vi.unstubAllEnvs();
});

const provider = createSimulatorProvider('/payments-simulator');

async function checkout(cents: unknown = 1000): Promise<PaymentAttempt> {
	const start = await startContribution({ store, provider }, { cents });
	if (start.kind !== 'redirect') throw new Error(`expected a redirect, got ${start.kind}`);
	const sessionId = start.checkoutUrl.split('/').pop() ?? '';
	const attempt = await findSimulatedCheckout(store, sessionId);
	if (!attempt) throw new Error('checkout not found');
	expect(start.checkoutUrl).toBe(`/payments-simulator/${sessionId}`);
	return attempt;
}

async function credits(): Promise<number> {
	const { rows } = await client.query<{ n: number }>('SELECT count(*)::int AS n FROM payments.contribution_credit');
	return rows[0]?.n ?? 0;
}

describe('offline contribution simulator', () => {
	it('pays €10 once: one paid attempt, one credit', async () => {
		const attempt = await checkout('1000');
		const result = await settleSimulatedCheckout(store, attempt, 'pay');
		expect(result).toMatchObject({
			kind: 'recorded',
			recording: { outcome: 'applied', status: 'paid', credited: true },
		});
		expect(await readAttempt(store, attempt.id)).toMatchObject({
			status: 'paid',
			amount: { cents: 1000, currency: 'eur' },
		});
		expect(await store.findCredit(attempt.id)).toMatchObject({ amount: { cents: 1000, currency: 'eur' } });
		expect(await credits()).toBe(1);
	});

	it('records a repeated notification once and never credits twice', async () => {
		const attempt = await checkout();
		await settleSimulatedCheckout(store, attempt, 'pay');
		const paid = await readAttempt(store, attempt.id);
		if (!paid) throw new Error('attempt vanished');
		for (let delivery = 0; delivery < 3; delivery += 1) {
			expect(await redeliverSimulatedEvent(store, paid)).toEqual({
				kind: 'recorded',
				recording: { outcome: 'duplicate' },
			});
		}
		expect(await settleSimulatedCheckout(store, paid, 'pay')).toEqual({ kind: 'not_open', attempt: paid });
		expect(await credits()).toBe(1);
	});

	it('keeps a declined attempt open and uncredited, so the visitor can pay again', async () => {
		const attempt = await checkout();
		expect(await settleSimulatedCheckout(store, attempt, 'decline')).toEqual({ kind: 'declined', attempt });
		expect(await readAttempt(store, attempt.id)).toMatchObject({ status: 'open' });
		expect(await credits()).toBe(0);
		await settleSimulatedCheckout(store, attempt, 'pay');
		expect(await readAttempt(store, attempt.id)).toMatchObject({ status: 'paid' });
		expect(await credits()).toBe(1);
	});

	it('expires a cancelled attempt without a credit, and a late payment for it is a conflict', async () => {
		const attempt = await checkout();
		expect(await settleSimulatedCheckout(store, attempt, 'cancel')).toMatchObject({
			kind: 'recorded',
			recording: { outcome: 'applied', status: 'expired', credited: false },
		});
		const late = simulatedProviderEvent(attempt, 'checkout_completed');
		if (!late) throw new Error('no event');
		expect(await recordProviderEvent(store, late)).toMatchObject({ outcome: 'conflict', credited: false });
		expect(await credits()).toBe(0);
	});

	it('retries after a decline or a cancel as a new attempt; the old one expires and never credits', async () => {
		const declined = await checkout();
		await settleSimulatedCheckout(store, declined, 'decline');
		const retry = await checkout();
		expect(retry.id).not.toBe(declined.id);
		await expireSimulatedCheckout(store, declined.id);
		await settleSimulatedCheckout(store, retry, 'pay');
		expect(await readAttempt(store, declined.id)).toMatchObject({ status: 'expired' });
		expect(await readAttempt(store, retry.id)).toMatchObject({ status: 'paid' });
		expect(await store.findCredit(declined.id)).toBeNull();
		expect(await credits()).toBe(1);
	});

	it('refuses checkout addresses it did not issue', async () => {
		const attempt = await checkout();
		for (const session of [attempt.id, 'sim_cs_unknown', 'cs_test_abc', 'sim_cs_../x', '']) {
			expect(await findSimulatedCheckout(store, session)).toBeNull();
		}
	});

	it('emits only test-mode events in provider-neutral form', async () => {
		const attempt = await checkout();
		expect(simulatedProviderEvent(attempt, 'checkout_completed')).toEqual({
			provider: 'simulator',
			eventId: `sim_evt_${attempt.providerSessionId}_checkout_completed`,
			type: 'checkout_completed',
			sessionId: attempt.providerSessionId,
			attemptId: attempt.id,
			amount: { cents: 1000, currency: 'eur' },
			paymentStatus: 'paid',
			livemode: false,
		});
	});
});
