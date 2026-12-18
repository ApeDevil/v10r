import { PGlite } from '@electric-sql/pglite';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AttemptLimit, PaymentProvider, PaymentStore } from './contract';
import { readAttempt, readOwnedAttempt, recordProviderEvent, startContribution } from './contribution';
import { createSqlPaymentStore, preparePaymentStore } from './sql-payment-store';
import { readStripeSandboxDelivery } from './stripe.adapter';
import {
	type CheckoutSessionFixture,
	checkoutEventBody,
	FIXTURE_WEBHOOK_SECRET,
	signFixture,
} from './stripe-event.fixtures';
import { STRIPE_SANDBOX_ATTEMPT_LIMIT } from './stripe-sandbox';

let client: PGlite;
let store: PaymentStore;
const network = vi.fn(() => Promise.reject(new Error('fixture tests must not reach the network')));

beforeAll(async () => {
	client = new PGlite();
	await preparePaymentStore(client);
	store = createSqlPaymentStore(client);
});

afterAll(() => client.close());

beforeEach(async () => {
	await client.exec('TRUNCATE payments.contribution_credit, payments.provider_event, payments.payment_attempt CASCADE');
	network.mockClear();
	vi.stubGlobal('fetch', network);
});

afterEach(() => {
	expect(network).not.toHaveBeenCalled();
	vi.unstubAllGlobals();
});

const OWNER = 'owner-a';
const OTHER_OWNER = 'owner-b';

function fakeCheckout(answer: 'session' | 'refused' = 'session') {
	const starts: string[] = [];
	const provider: PaymentProvider = {
		id: 'stripe-sandbox',
		async startCheckout(request) {
			starts.push(request.idempotencyKey);
			if (answer === 'refused') return { ok: false, delivery: 'not_sent', reason: 'invalid_request_error' };
			return {
				ok: true,
				sessionId: `cs_test_${request.idempotencyKey}`,
				checkoutUrl: `https://checkout.stripe.com/c/pay/cs_test_${request.idempotencyKey}`,
			};
		},
	};
	return { provider, starts };
}

async function checkout(
	ownerId = OWNER,
	requestKey: string | null = null,
	attemptLimit = STRIPE_SANDBOX_ATTEMPT_LIMIT,
) {
	const { provider } = fakeCheckout();
	const start = await startContribution({ store, provider, attemptLimit }, { ownerId, cents: '1000', requestKey });
	if (start.kind !== 'redirect') throw new Error(`expected a redirect, got ${start.kind}`);
	const attempt = await readAttempt(store, start.attemptId);
	if (!attempt?.providerSessionId) throw new Error('attempt has no Checkout Session');
	return { attemptId: attempt.id, sessionId: attempt.providerSessionId };
}

async function deliver(fixture: CheckoutSessionFixture) {
	const body = checkoutEventBody(fixture);
	const delivery = await readStripeSandboxDelivery(body, signFixture(body), FIXTURE_WEBHOOK_SECRET);
	if (delivery.kind !== 'event') return delivery;
	return recordProviderEvent(store, delivery.event);
}

async function credits(): Promise<number> {
	const { rows } = await client.query<{ n: number }>('SELECT count(*)::int AS n FROM payments.contribution_credit');
	return rows[0]?.n ?? 0;
}

async function events(): Promise<number> {
	const { rows } = await client.query<{ n: number }>('SELECT count(*)::int AS n FROM payments.provider_event');
	return rows[0]?.n ?? 0;
}

describe('€10 through hosted Checkout, recorded only by the signed webhook', () => {
	it('credits a paid €10 contribution once', async () => {
		const { attemptId, sessionId } = await checkout();
		expect(await readAttempt(store, attemptId)).toMatchObject({ status: 'open' });
		expect(await deliver({ sessionId, attemptId })).toMatchObject({
			outcome: 'applied',
			status: 'paid',
			credited: true,
		});
		expect(await store.findCredit(attemptId)).toMatchObject({ amount: { cents: 1000, currency: 'eur' } });
		expect(await credits()).toBe(1);
	});

	it('records a replayed event once and never credits twice', async () => {
		const { attemptId, sessionId } = await checkout();
		await deliver({ sessionId, attemptId });
		for (let replay = 0; replay < 3; replay += 1) {
			expect(await deliver({ sessionId, attemptId })).toEqual({ outcome: 'duplicate' });
		}
		expect(await credits()).toBe(1);
	});

	it('credits once under concurrent deliveries of one event and of two events for one payment', async () => {
		const { attemptId, sessionId } = await checkout();
		const outcomes = await Promise.all([
			deliver({ sessionId, attemptId }),
			deliver({ sessionId, attemptId }),
			deliver({ sessionId, attemptId, type: 'checkout.session.async_payment_succeeded' }),
			deliver({ sessionId, attemptId, type: 'checkout.session.async_payment_succeeded' }),
		]);
		expect(outcomes.filter((outcome) => 'credited' in outcome && outcome.credited)).toHaveLength(1);
		expect(outcomes.filter((outcome) => 'outcome' in outcome && outcome.outcome === 'duplicate')).toHaveLength(2);
		expect(await credits()).toBe(1);
	});

	it('settles a delayed payment through processing, in either order', async () => {
		const first = await checkout();
		await deliver({ ...first, paymentStatus: 'unpaid' });
		expect(await readAttempt(store, first.attemptId)).toMatchObject({ status: 'processing' });
		await deliver({ ...first, type: 'checkout.session.async_payment_succeeded' });
		expect(await readAttempt(store, first.attemptId)).toMatchObject({ status: 'paid' });

		const second = await checkout();
		await deliver({ ...second, type: 'checkout.session.async_payment_succeeded' });
		await deliver({ ...second, paymentStatus: 'unpaid' });
		expect(await readAttempt(store, second.attemptId)).toMatchObject({ status: 'paid' });
		expect(await credits()).toBe(2);
	});

	it('keeps a declined or abandoned Checkout uncredited, and a late payment after expiry is a conflict', async () => {
		const declined = await checkout();
		await deliver({ ...declined, type: 'checkout.session.async_payment_failed', paymentStatus: 'unpaid' });
		expect(await readAttempt(store, declined.attemptId)).toMatchObject({ status: 'failed' });

		const abandoned = await checkout();
		await deliver({ ...abandoned, type: 'checkout.session.expired', paymentStatus: 'unpaid' });
		expect(await readAttempt(store, abandoned.attemptId)).toMatchObject({ status: 'expired' });
		expect(await deliver({ ...abandoned, eventId: 'evt_late' })).toMatchObject({
			outcome: 'conflict',
			credited: false,
		});
		expect(await credits()).toBe(0);
	});

	it('records a wrong amount, a foreign currency, a missing amount or a foreign attempt id without crediting', async () => {
		const { attemptId, sessionId } = await checkout();
		const wrong: CheckoutSessionFixture[] = [
			{ sessionId, attemptId, eventId: 'evt_amount', amountTotal: 100 },
			{ sessionId, attemptId, eventId: 'evt_currency', currency: 'usd' },
			{ sessionId, attemptId, eventId: 'evt_no_amount', amountTotal: null },
			{ sessionId, attemptId: 'someone-else', eventId: 'evt_attempt' },
		];
		for (const fixture of wrong) expect(await deliver(fixture)).toMatchObject({ outcome: 'mismatch', credited: false });
		expect(await readAttempt(store, attemptId)).toMatchObject({ status: 'open' });
		expect(await credits()).toBe(0);
	});

	it('records an event for a session it never issued without crediting', async () => {
		expect(await deliver({ sessionId: 'cs_test_unknown', attemptId: null })).toMatchObject({
			outcome: 'unknown_session',
			credited: false,
		});
	});

	it('refuses a live event before anything is written', async () => {
		const { attemptId, sessionId } = await checkout();
		expect(await deliver({ sessionId, attemptId, livemode: true })).toEqual({ kind: 'live' });
		expect(await events()).toBe(0);
		expect(await credits()).toBe(0);
	});

	it('credits nothing for a redirect: the return page only reads', async () => {
		const { attemptId } = await checkout();
		expect(await readOwnedAttempt(store, OWNER, attemptId)).toMatchObject({ status: 'open' });
		expect(await credits()).toBe(0);
	});
});

describe('owner isolation and bounded creation', () => {
	it('shows an attempt only to the owner who started it', async () => {
		const { attemptId } = await checkout(OWNER);
		expect(await readOwnedAttempt(store, OWNER, attemptId)).not.toBeNull();
		expect(await readOwnedAttempt(store, OTHER_OWNER, attemptId)).toBeNull();
		expect(await readOwnedAttempt(store, OWNER, 'no-such-attempt')).toBeNull();
	});

	it('keeps request keys apart per owner', async () => {
		const mine = await checkout(OWNER, 'shared-form-key');
		const theirs = await checkout(OTHER_OWNER, 'shared-form-key');
		expect(theirs.attemptId).not.toBe(mine.attemptId);
	});

	it('answers a retry with the same key by the same attempt, one Checkout Session, and refuses another amount', async () => {
		const { provider, starts } = fakeCheckout();
		const deps = { store, provider, attemptLimit: STRIPE_SANDBOX_ATTEMPT_LIMIT };
		const first = await startContribution(deps, { ownerId: OWNER, cents: 1000, requestKey: 'retry-key-1' });
		const again = await startContribution(deps, { ownerId: OWNER, cents: '1000', requestKey: 'retry-key-1' });
		expect(again).toEqual(first);
		expect(starts).toHaveLength(1);
		expect(await startContribution(deps, { ownerId: OWNER, cents: 5000, requestKey: 'retry-key-1' })).toEqual({
			kind: 'request_key_conflict',
		});
	});

	it('refuses amounts outside €1 to €100 and other currencies before anything is written or sent', async () => {
		const { provider, starts } = fakeCheckout();
		for (const request of [{ cents: 99 }, { cents: 10_001 }, { cents: '10.00' }, { cents: 1000, currency: 'usd' }]) {
			const start = await startContribution(
				{ store, provider, attemptLimit: STRIPE_SANDBOX_ATTEMPT_LIMIT },
				{ ownerId: OWNER, ...request },
			);
			expect(start.kind).toBe('invalid_amount');
		}
		expect(starts).toHaveLength(0);
		const { rows } = await client.query('SELECT 1 FROM payments.payment_attempt');
		expect(rows).toHaveLength(0);
	});

	it('admits exactly one of several concurrent starts at the last free slot', async () => {
		const attemptLimit: AttemptLimit = { attempts: 3, windowSeconds: 3600 };
		await checkout(OWNER, null, attemptLimit);
		await checkout(OWNER, null, attemptLimit);
		const { provider, starts } = fakeCheckout();
		const results = await Promise.all(
			Array.from({ length: 4 }, () =>
				startContribution({ store, provider, attemptLimit }, { ownerId: OWNER, cents: 1000 }),
			),
		);
		expect(results.filter((result) => result.kind === 'redirect')).toHaveLength(1);
		expect(results.filter((result) => result.kind === 'attempt_limit_reached')).toHaveLength(3);
		expect(starts).toHaveLength(1);
		expect((await checkout(OTHER_OWNER, null, attemptLimit)).attemptId).toBeTruthy();
	});

	it('lets copies of one request key share a slot, even when the attempt limit is spent', async () => {
		const attemptLimit: AttemptLimit = { attempts: 1, windowSeconds: 3600 };
		const first = await checkout(OWNER, 'only-key-1', attemptLimit);
		const copy = await checkout(OWNER, 'only-key-1', attemptLimit);
		expect(copy.attemptId).toBe(first.attemptId);
		const { provider } = fakeCheckout();
		expect(
			await startContribution(
				{ store, provider, attemptLimit },
				{ ownerId: OWNER, cents: 1000, requestKey: 'other-key-1' },
			),
		).toEqual({ kind: 'attempt_limit_reached' });
	});

	it('counts a failed start against the attempt limit, so refusals cannot loop on Stripe', async () => {
		const attemptLimit: AttemptLimit = { attempts: 2, windowSeconds: 3600 };
		const refusing = fakeCheckout('refused');
		for (let failed = 0; failed < 2; failed += 1) {
			const start = await startContribution(
				{ store, provider: refusing.provider, attemptLimit },
				{ ownerId: OWNER, cents: 1000 },
			);
			expect(start.kind).toBe('start_failed');
		}
		const after = await startContribution(
			{ store, provider: refusing.provider, attemptLimit },
			{ ownerId: OWNER, cents: 1000 },
		);
		expect(after).toEqual({ kind: 'attempt_limit_reached' });
		expect(refusing.starts).toHaveLength(2);
		expect(await credits()).toBe(0);
	});

	it('frees the attempt limit once the window has passed', async () => {
		const attemptLimit: AttemptLimit = { attempts: 1, windowSeconds: 3600 };
		const { attemptId } = await checkout(OWNER, null, attemptLimit);
		await client.query(`UPDATE payments.payment_attempt SET created_at = now() - interval '2 hours' WHERE id = $1`, [
			attemptId,
		]);
		expect((await checkout(OWNER, null, attemptLimit)).attemptId).not.toBe(attemptId);
	});
});
