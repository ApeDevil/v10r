import { PGlite } from '@electric-sql/pglite';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AttemptLimit, PaymentAttemptStatus, PaymentProvider, PaymentStore } from './contract';
import { expireAttempt, readAttempt, readOwnedAttempt, recordProviderEvent, startContribution } from './contribution';
import { createSqlPaymentStore, preparePaymentStore } from './sql-payment-store';
import { readStripeSandboxDelivery } from './stripe.adapter';
import {
	type CheckoutSessionFixture,
	checkoutEventBody,
	FIXTURE_WEBHOOK_SECRET,
	signFixture,
} from './stripe-event.fixtures';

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

afterEach(async () => {
	expect(network).not.toHaveBeenCalled();
	vi.unstubAllGlobals();
	expect(await falseOrDuplicateCredits()).toEqual([]);
});

const OWNER = 'owner-a';
const ROOMY: AttemptLimit = { attempts: 1000, windowSeconds: 3600 };

const provider: PaymentProvider = {
	id: 'stripe-sandbox',
	async startCheckout(request) {
		return {
			ok: true,
			sessionId: `cs_test_${request.idempotencyKey}`,
			checkoutUrl: `https://checkout.stripe.com/c/pay/cs_test_${request.idempotencyKey}`,
		};
	},
};

async function checkout(cents = 1000) {
	const start = await startContribution({ store, provider, attemptLimit: ROOMY }, { ownerId: OWNER, cents });
	if (start.kind !== 'redirect') throw new Error(`expected a redirect, got ${start.kind}`);
	const attempt = await readAttempt(store, start.attemptId);
	if (!attempt?.providerSessionId) throw new Error('attempt has no Checkout Session');
	return { attemptId: attempt.id, sessionId: attempt.providerSessionId };
}

async function deliver(fixture: CheckoutSessionFixture, signature?: string) {
	const body = checkoutEventBody(fixture);
	const delivery = await readStripeSandboxDelivery(body, signature ?? signFixture(body), FIXTURE_WEBHOOK_SECRET);
	if (delivery.kind !== 'event') return delivery;
	return recordProviderEvent(store, delivery.event);
}

async function status(attemptId: string): Promise<PaymentAttemptStatus | undefined> {
	return (await readAttempt(store, attemptId))?.status;
}

async function count(table: 'contribution_credit' | 'provider_event'): Promise<number> {
	const { rows } = await client.query<{ n: number }>(`SELECT count(*)::int AS n FROM payments.${table}`);
	return rows[0]?.n ?? 0;
}

async function falseOrDuplicateCredits(): Promise<unknown[]> {
	const { rows } = await client.query(
		`SELECT a.id, a.status, a.amount_cents, a.currency, c.amount_cents AS credit_cents, c.currency AS credit_currency,
		        (SELECT count(*)::int FROM payments.contribution_credit d WHERE d.attempt_id = a.id) AS credits
		 FROM payments.payment_attempt a
		 LEFT JOIN payments.contribution_credit c ON c.attempt_id = a.id
		 WHERE (a.status = 'paid') <> (c.attempt_id IS NOT NULL)
		    OR c.amount_cents <> a.amount_cents
		    OR c.currency <> a.currency
		    OR (SELECT count(*) FROM payments.contribution_credit d WHERE d.attempt_id = a.id) > 1`,
	);
	return rows;
}

const PAID = { type: 'checkout.session.completed', paymentStatus: 'paid' } as const;
const PENDING = { type: 'checkout.session.completed', paymentStatus: 'unpaid' } as const;
const SETTLED = { type: 'checkout.session.async_payment_succeeded', paymentStatus: 'paid' } as const;
const DECLINED = { type: 'checkout.session.async_payment_failed', paymentStatus: 'unpaid' } as const;
const EXPIRED = { type: 'checkout.session.expired', paymentStatus: 'unpaid' } as const;

describe('out-of-order notifications', () => {
	it('keeps a paid attempt paid and credited once when a failure or expiry arrives after it', async () => {
		const session = await checkout();
		await deliver({ ...session, ...PAID, eventId: 'evt_paid' });
		expect(await deliver({ ...session, ...DECLINED, eventId: 'evt_failed_late' })).toMatchObject({
			outcome: 'unchanged',
			status: 'paid',
			credited: false,
		});
		expect(await deliver({ ...session, ...EXPIRED, eventId: 'evt_expired_late' })).toMatchObject({
			outcome: 'unchanged',
			status: 'paid',
			credited: false,
		});
		expect(await status(session.attemptId)).toBe('paid');
		expect(await count('contribution_credit')).toBe(1);
	});

	it('keeps a failed delayed payment failed when its earlier completion arrives last', async () => {
		const session = await checkout();
		await deliver({ ...session, ...DECLINED, eventId: 'evt_failed' });
		expect(await deliver({ ...session, ...PENDING, eventId: 'evt_completed_late' })).toMatchObject({
			outcome: 'unchanged',
			status: 'failed',
		});
		expect(await status(session.attemptId)).toBe('failed');
		expect(await count('contribution_credit')).toBe(0);
	});

	it('never lets an expiry overtake a delayed payment that is still processing', async () => {
		const session = await checkout();
		await deliver({ ...session, ...PENDING, eventId: 'evt_pending' });
		expect(await deliver({ ...session, ...EXPIRED, eventId: 'evt_expired' })).toMatchObject({
			outcome: 'unchanged',
			status: 'processing',
		});
		expect(await deliver({ ...session, ...SETTLED, eventId: 'evt_settled' })).toMatchObject({
			outcome: 'applied',
			status: 'paid',
			credited: true,
		});
	});
});

describe('concurrent conflicting notifications', () => {
	it('settles one outcome when payment, failure and expiry race for one attempt', async () => {
		for (let round = 0; round < 12; round += 1) {
			const session = await checkout();
			const racing = [
				{ ...PAID, eventId: `evt_${round}_paid` },
				{ ...DECLINED, eventId: `evt_${round}_failed` },
				{ ...EXPIRED, eventId: `evt_${round}_expired` },
			];
			const order = round % 2 === 0 ? racing : [...racing].reverse();
			const outcomes = await Promise.all(order.map((event) => deliver({ ...session, ...event })));
			expect(outcomes.filter((outcome) => 'outcome' in outcome && outcome.outcome === 'applied')).toHaveLength(1);
			expect(['paid', 'failed', 'expired']).toContain(await status(session.attemptId));
		}
	});

	it('lets either the local expiry or the payment win, never both', async () => {
		for (let round = 0; round < 12; round += 1) {
			const session = await checkout();
			const pay = () => deliver({ ...session, ...PAID, eventId: `evt_${round}_paid` });
			const expire = () => expireAttempt(store, session.attemptId);
			const [recorded, expired] =
				round % 2 === 0
					? await Promise.all([pay(), expire()])
					: await Promise.all([expire(), pay()]).then(([e, r]) => [r, e] as const);
			const final = await status(session.attemptId);
			if (expired) {
				expect(final).toBe('expired');
				expect(recorded).toMatchObject({ outcome: 'conflict', credited: false });
			} else {
				expect(final).toBe('paid');
				expect(recorded).toMatchObject({ outcome: 'applied', credited: true });
			}
		}
	});
});

type Notification = 'paid' | 'pending' | 'settled' | 'declined' | 'expired';

const NOTIFICATIONS: Record<Notification, Pick<CheckoutSessionFixture, 'type' | 'paymentStatus'>> = {
	paid: PAID,
	pending: PENDING,
	settled: SETTLED,
	declined: DECLINED,
	expired: EXPIRED,
};

function expectedStatus(firstArrivals: readonly Notification[]): PaymentAttemptStatus {
	let current: PaymentAttemptStatus = 'open';
	for (const notification of firstArrivals) {
		const open = current === 'open';
		const unsettled = open || current === 'processing';
		if (notification === 'pending' && open) current = 'processing';
		if ((notification === 'paid' || notification === 'settled') && unsettled) current = 'paid';
		if (notification === 'declined' && unsettled) current = 'failed';
		if (notification === 'expired' && open) current = 'expired';
	}
	return current;
}

function shuffled<T>(items: readonly T[], seed: number): T[] {
	const copy = [...items];
	let state = seed;
	for (let index = copy.length - 1; index > 0; index -= 1) {
		state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;
		const other = state % (index + 1);
		[copy[index], copy[other]] = [copy[other] as T, copy[index] as T];
	}
	return copy;
}

describe('repeated notifications in any order', () => {
	const kinds = Object.keys(NOTIFICATIONS) as Notification[];
	const deliveries = [...kinds, ...kinds, ...kinds];

	it('reaches the lifecycle outcome of the first arrivals and records each event once, one after another', async () => {
		for (let seed = 1; seed <= 40; seed += 1) {
			const session = await checkout();
			const order = shuffled(deliveries, seed);
			const duplicates = [];
			for (const kind of order) {
				const recorded = await deliver({ ...session, ...NOTIFICATIONS[kind], eventId: `evt_${seed}_${kind}` });
				if ('outcome' in recorded && recorded.outcome === 'duplicate') duplicates.push(kind);
			}
			expect(duplicates).toHaveLength(kinds.length * 2);
			const firstArrivals = order.filter((kind, index) => order.indexOf(kind) === index);
			expect(await status(session.attemptId), `seed ${seed}: ${firstArrivals.join(' > ')}`).toBe(
				expectedStatus(firstArrivals),
			);
		}
		expect(await count('provider_event')).toBe(40 * kinds.length);
	});

	it('records each event once and credits at most once when every copy arrives at the same time', async () => {
		for (let seed = 41; seed <= 70; seed += 1) {
			const session = await checkout();
			const outcomes = await Promise.all(
				shuffled(deliveries, seed).map((kind) =>
					deliver({ ...session, ...NOTIFICATIONS[kind], eventId: `evt_${seed}_${kind}` }),
				),
			);
			const duplicates = outcomes.filter((outcome) => 'outcome' in outcome && outcome.outcome === 'duplicate');
			const credited = outcomes.filter((outcome) => 'credited' in outcome && outcome.credited);
			expect(duplicates).toHaveLength(kinds.length * 2);
			expect(credited.length).toBe((await status(session.attemptId)) === 'paid' ? 1 : 0);
		}
	});
});

describe('decline, cancel and retry from the owner page', () => {
	it('credits only the retry after a declined delayed payment, and keeps the two sessions apart', async () => {
		const declined = await checkout();
		await deliver({ ...declined, ...PENDING, eventId: 'evt_first_pending' });
		await deliver({ ...declined, ...DECLINED, eventId: 'evt_first_failed' });
		const retry = await checkout();
		expect(retry.attemptId).not.toBe(declined.attemptId);
		expect(
			await deliver({ sessionId: retry.sessionId, attemptId: declined.attemptId, ...PAID, eventId: 'evt_crossed' }),
		).toMatchObject({ outcome: 'mismatch', credited: false });
		await deliver({ ...retry, ...PAID, eventId: 'evt_retry_paid' });
		expect(await status(declined.attemptId)).toBe('failed');
		expect(await status(retry.attemptId)).toBe('paid');
		expect(await store.findCredit(declined.attemptId)).toBeNull();
		expect(await store.findCredit(retry.attemptId)).toMatchObject({ providerEventId: 'evt_retry_paid' });
	});

	it('keeps a cancelled Checkout open and uncredited until Stripe expires it, then credits the next attempt once', async () => {
		const cancelled = await checkout();
		expect(await readOwnedAttempt(store, OWNER, cancelled.attemptId)).toMatchObject({ status: 'open' });
		expect(await count('provider_event')).toBe(0);
		await deliver({ ...cancelled, ...EXPIRED, eventId: 'evt_cancelled_expired' });
		expect(await deliver({ ...cancelled, ...EXPIRED, eventId: 'evt_cancelled_expired' })).toEqual({
			outcome: 'duplicate',
		});
		expect(await status(cancelled.attemptId)).toBe('expired');

		const next = await checkout();
		await deliver({ ...next, ...PAID, eventId: 'evt_next_paid' });
		expect(await count('contribution_credit')).toBe(1);
		expect(await store.findCredit(cancelled.attemptId)).toBeNull();
	});

	it('pays a card retried inside the same Checkout once: a decline shown by Checkout sends no event', async () => {
		const session = await checkout();
		expect(await status(session.attemptId)).toBe('open');
		await deliver({ ...session, ...PAID, eventId: 'evt_second_card' });
		expect(await status(session.attemptId)).toBe('paid');
		expect(await count('contribution_credit')).toBe(1);
	});
});

describe('notifications that never reach the store', () => {
	it('writes nothing for an unsigned, forged, stale or tampered delivery, then credits the genuine one once', async () => {
		const session = await checkout();
		const fixture = { ...session, ...PAID, eventId: 'evt_genuine' };
		const body = checkoutEventBody(fixture);
		const refused = [
			await readStripeSandboxDelivery(body, null, FIXTURE_WEBHOOK_SECRET),
			await readStripeSandboxDelivery(body, signFixture(body, { secret: 'whsec_other' }), FIXTURE_WEBHOOK_SECRET),
			await readStripeSandboxDelivery(
				body,
				signFixture(body, { timestamp: Math.floor(Date.now() / 1000) - 3600 }),
				FIXTURE_WEBHOOK_SECRET,
			),
			await readStripeSandboxDelivery(
				body.replace('"amount_total":1000', '"amount_total":100000'),
				signFixture(body),
				FIXTURE_WEBHOOK_SECRET,
			),
		];
		expect(refused).toEqual(Array(4).fill({ kind: 'invalid_signature' }));
		expect(await count('provider_event')).toBe(0);
		expect(await deliver(fixture)).toMatchObject({ outcome: 'applied', credited: true });
	});

	it('writes nothing for a live event, even one that names an attempt it would pay', async () => {
		const session = await checkout();
		expect(await deliver({ ...session, ...PAID, livemode: true })).toEqual({ kind: 'live' });
		expect(await deliver({ ...session, ...PAID, sessionLivemode: true, livemode: false })).toEqual({ kind: 'live' });
		expect(await count('provider_event')).toBe(0);
		expect(await status(session.attemptId)).toBe('open');
	});
});
