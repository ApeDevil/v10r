import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { CheckoutRequest, CheckoutStart, PaymentProvider, PaymentStore, ProviderEvent } from './contract';
import { expireAttempt, readAttempt, recordProviderEvent, startContribution } from './contribution';
import { createSqlPaymentStore, InvalidAttemptTransitionError, preparePaymentStore } from './sql-payment-store';

let client: PGlite;
let store: PaymentStore;

beforeAll(async () => {
	client = new PGlite();
	await preparePaymentStore(client);
	store = createSqlPaymentStore(client);
});

afterAll(() => client.close());

beforeEach(async () => {
	await client.exec('TRUNCATE payments.contribution_credit, payments.provider_event, payments.payment_attempt CASCADE');
});

function countingProvider(answer?: (request: CheckoutRequest) => CheckoutStart | Promise<CheckoutStart>) {
	const requests: CheckoutRequest[] = [];
	const provider: PaymentProvider = {
		id: 'stripe-sandbox',
		async startCheckout(request) {
			requests.push(request);
			if (answer) return answer(request);
			return {
				ok: true,
				sessionId: `cs-${request.idempotencyKey}`,
				checkoutUrl: `https://checkout.invalid/${request.idempotencyKey}`,
			};
		},
	};
	return { provider, requests };
}

const OWNER = 'owner-a';
const attemptLimit = { attempts: 1000, windowSeconds: 3600 };

let ids = 0;
const newAttemptId = () => `att-${++ids}`;

async function opened(cents: unknown = 1000, requestKey: string | null = null) {
	const { provider, requests } = countingProvider();
	const start = await startContribution(
		{ store, provider, newAttemptId, attemptLimit },
		{ ownerId: OWNER, cents, requestKey },
	);
	if (start.kind !== 'redirect') throw new Error(`expected a redirect, got ${start.kind}`);
	const attempt = await readAttempt(store, start.attemptId);
	if (!attempt?.providerSessionId) throw new Error('attempt has no session');
	return { attempt, sessionId: attempt.providerSessionId, requests };
}

function eventFor(sessionId: string, attemptId: string, overrides: Partial<ProviderEvent> = {}): ProviderEvent {
	return {
		provider: 'stripe-sandbox',
		eventId: `evt-${sessionId}`,
		type: 'checkout_completed',
		sessionId,
		attemptId,
		amount: { cents: 1000, currency: 'eur' },
		paymentStatus: 'paid',
		livemode: false,
		...overrides,
	};
}

async function creditCount(): Promise<number> {
	const { rows } = await client.query<{ n: number }>('SELECT count(*)::int AS n FROM payments.contribution_credit');
	return rows[0]?.n ?? 0;
}

describe('starting a contribution', () => {
	it('validates the amount on the server before anything is written or sent', async () => {
		const { provider, requests } = countingProvider();
		for (const cents of ['10.00', 99, 10_001, -1000, 'abc']) {
			const start = await startContribution({ store, provider, newAttemptId, attemptLimit }, { ownerId: OWNER, cents });
			expect(start.kind).toBe('invalid_amount');
		}
		const usd = await startContribution(
			{ store, provider, newAttemptId, attemptLimit },
			{ ownerId: OWNER, cents: 1000, currency: 'usd' },
		);
		expect(usd).toEqual({ kind: 'invalid_amount', refusal: 'unsupported_currency' });
		expect(requests).toHaveLength(0);
		const { rows } = await client.query('SELECT 1 FROM payments.payment_attempt');
		expect(rows).toHaveLength(0);
	});

	it('creates an open attempt bound to its amount and hands the provider the attempt id as its idempotency key', async () => {
		const { attempt, requests } = await opened(1000);
		expect(attempt).toMatchObject({
			status: 'open',
			amount: { cents: 1000, currency: 'eur' },
			purpose: 'contribution',
		});
		expect(requests).toEqual([
			{
				attemptId: attempt.id,
				purpose: 'contribution',
				amount: { cents: 1000, currency: 'eur' },
				idempotencyKey: attempt.id,
			},
		]);
	});

	it('answers a repeated request with the same key by the same attempt and checkout, without a second provider call', async () => {
		const { provider, requests } = countingProvider();
		const deps = { store, provider, newAttemptId, attemptLimit };
		const first = await startContribution(deps, { ownerId: OWNER, cents: 1000, requestKey: 'request-key-1' });
		const again = await startContribution(deps, { ownerId: OWNER, cents: '1000', requestKey: 'request-key-1' });
		expect(again).toEqual(first);
		expect(requests).toHaveLength(1);
	});

	it('refuses to reuse a request key for another amount', async () => {
		const { provider } = countingProvider();
		const deps = { store, provider, newAttemptId, attemptLimit };
		await startContribution(deps, { ownerId: OWNER, cents: 1000, requestKey: 'request-key-2' });
		expect(await startContribution(deps, { ownerId: OWNER, cents: 2000, requestKey: 'request-key-2' })).toEqual({
			kind: 'request_key_conflict',
		});
		expect(await startContribution(deps, { ownerId: OWNER, cents: 1000, requestKey: 'bad key!' })).toEqual({
			kind: 'invalid_request_key',
		});
	});

	it('marks an attempt failed when the provider refused it, and a retry is a new attempt', async () => {
		const refusing = countingProvider(() => ({ ok: false, delivery: 'not_sent', reason: 'declined to start' }));
		const failed = await startContribution(
			{ store, provider: refusing.provider, newAttemptId, attemptLimit },
			{ ownerId: OWNER, cents: 1000 },
		);
		expect(failed.kind).toBe('start_failed');
		if (failed.kind !== 'start_failed') return;
		expect(await readAttempt(store, failed.attemptId)).toMatchObject({
			status: 'failed',
			failureReason: 'start_refused',
		});

		const retry = await opened(1000);
		expect(retry.attempt.id).not.toBe(failed.attemptId);
	});

	it('keeps an attempt open when the provider may have created a session, and the keyed retry reuses its idempotency key', async () => {
		let calls = 0;
		const flaky = countingProvider((request) => {
			calls += 1;
			if (calls === 1) throw new Error('timeout');
			return { ok: true, sessionId: `cs-${request.idempotencyKey}`, checkoutUrl: 'https://checkout.invalid/x' };
		});
		const deps = { store, provider: flaky.provider, newAttemptId, attemptLimit };
		const first = await startContribution(deps, { ownerId: OWNER, cents: 1000, requestKey: 'request-key-3' });
		expect(first.kind).toBe('start_unconfirmed');
		const second = await startContribution(deps, { ownerId: OWNER, cents: 1000, requestKey: 'request-key-3' });
		expect(second.kind).toBe('redirect');
		expect(flaky.requests.map((r) => r.idempotencyKey)).toEqual([
			flaky.requests[0]?.attemptId,
			flaky.requests[0]?.attemptId,
		]);
	});

	it('does not restart a keyed attempt that is already paid', async () => {
		const { attempt, sessionId } = await opened(1000, 'request-key-4');
		await recordProviderEvent(store, eventFor(sessionId, attempt.id));
		const { provider, requests } = countingProvider();
		const again = await startContribution(
			{ store, provider, newAttemptId, attemptLimit },
			{ ownerId: OWNER, cents: 1000, requestKey: 'request-key-4' },
		);
		expect(again.kind).toBe('not_open');
		expect(requests).toHaveLength(0);
	});

	it('refuses to bind a second provider session to one attempt', async () => {
		const { attempt } = await opened(1000);
		expect((await store.bindCheckout(attempt.id, 'cs-other', 'https://checkout.invalid/other')).kind).toBe('conflict');
	});
});

describe('recording provider events', () => {
	it('credits a paid attempt exactly once under repeated deliveries of one event', async () => {
		const { attempt, sessionId } = await opened(1000);
		const paid = eventFor(sessionId, attempt.id);
		const results = await Promise.all([1, 2, 3, 4, 5].map(() => recordProviderEvent(store, paid)));
		expect(results.filter((r) => r.outcome === 'applied')).toHaveLength(1);
		expect(results.filter((r) => r.outcome === 'duplicate')).toHaveLength(4);
		expect(await creditCount()).toBe(1);
		expect(await store.findCredit(attempt.id)).toMatchObject({
			amount: { cents: 1000, currency: 'eur' },
			providerEventId: paid.eventId,
		});
		expect(await readAttempt(store, attempt.id)).toMatchObject({ status: 'paid' });
	});

	it('credits once when two different events report one payment, in either order', async () => {
		for (const order of [
			['checkout_completed', 'checkout_async_payment_succeeded'],
			['checkout_async_payment_succeeded', 'checkout_completed'],
		] as const) {
			const { attempt, sessionId } = await opened(1000);
			const recorded = [];
			for (const type of order) {
				recorded.push(
					await recordProviderEvent(store, eventFor(sessionId, attempt.id, { type, eventId: `${sessionId}-${type}` })),
				);
			}
			expect(recorded.map((r) => r.outcome)).toEqual(['applied', 'unchanged']);
			expect(await store.findCredit(attempt.id)).not.toBeNull();
		}
		expect(await creditCount()).toBe(2);
	});

	it('settles a delayed payment through processing', async () => {
		const { attempt, sessionId } = await opened(1000);
		const pending = await recordProviderEvent(
			store,
			eventFor(sessionId, attempt.id, { eventId: 'evt-pending', paymentStatus: 'unpaid' }),
		);
		expect(pending).toMatchObject({ outcome: 'applied', status: 'processing', credited: false });
		const settled = await recordProviderEvent(
			store,
			eventFor(sessionId, attempt.id, { eventId: 'evt-settled', type: 'checkout_async_payment_succeeded' }),
		);
		expect(settled).toMatchObject({ outcome: 'applied', status: 'paid', credited: true });
	});

	it('never credits a failed or expired attempt, and reports a later payment as a conflict', async () => {
		const failed = await opened(1000);
		await recordProviderEvent(
			store,
			eventFor(failed.sessionId, failed.attempt.id, {
				eventId: 'evt-f1',
				type: 'checkout_async_payment_failed',
				paymentStatus: 'unpaid',
			}),
		);
		const late = await recordProviderEvent(store, eventFor(failed.sessionId, failed.attempt.id, { eventId: 'evt-f2' }));
		expect(late).toMatchObject({ outcome: 'conflict', status: 'failed', credited: false });

		const expired = await opened(1000);
		expect(await expireAttempt(store, expired.attempt.id)).toMatchObject({ status: 'expired' });
		const afterExpiry = await recordProviderEvent(
			store,
			eventFor(expired.sessionId, expired.attempt.id, { eventId: 'evt-e1' }),
		);
		expect(afterExpiry).toMatchObject({ outcome: 'conflict', status: 'expired', credited: false });
		expect(await creditCount()).toBe(0);
	});

	it('records a mismatched amount without crediting or moving the attempt', async () => {
		const { attempt, sessionId } = await opened(1000);
		const mismatch = await recordProviderEvent(
			store,
			eventFor(sessionId, attempt.id, { amount: { cents: 100, currency: 'eur' } }),
		);
		expect(mismatch).toMatchObject({ outcome: 'mismatch', status: 'open', credited: false });
		const { rows } = await client.query<{ outcome: string }>('SELECT outcome FROM payments.provider_event');
		expect(rows).toEqual([{ outcome: 'mismatch' }]);
	});

	it('records an event for an unknown session without crediting', async () => {
		const recorded = await recordProviderEvent(store, eventFor('cs-unknown', 'att-unknown'));
		expect(recorded).toEqual({ outcome: 'unknown_session', attemptId: null, status: null, credited: false });
		expect(await creditCount()).toBe(0);
	});

	it('refuses a live event before anything is written', async () => {
		const { attempt, sessionId } = await opened(1000);
		expect(await recordProviderEvent(store, eventFor(sessionId, attempt.id, { livemode: true }))).toEqual({
			outcome: 'refused_live',
		});
		const { rows } = await client.query('SELECT 1 FROM payments.provider_event');
		expect(rows).toHaveLength(0);
		expect(await readAttempt(store, attempt.id)).toMatchObject({ status: 'open' });
	});

	it('writes nothing when the handler fails before commit, so the redelivery applies once', async () => {
		const { attempt, sessionId } = await opened(1000);
		const paid = eventFor(sessionId, attempt.id);
		await expect(
			store.recordEvent(paid, () => {
				throw new Error('crash before commit');
			}),
		).rejects.toThrow('crash before commit');
		const { rows } = await client.query('SELECT 1 FROM payments.provider_event');
		expect(rows).toHaveLength(0);
		expect((await recordProviderEvent(store, paid)).outcome).toBe('applied');
		expect((await recordProviderEvent(store, paid)).outcome).toBe('duplicate');
		expect(await creditCount()).toBe(1);
	});
});

describe('the store holds the rules on its own', () => {
	it('rejects an invalid transition before touching the row', async () => {
		const { attempt } = await opened(1000);
		await expect(store.transitionAttempt({ attemptId: attempt.id, from: ['paid'], to: 'open' })).rejects.toBeInstanceOf(
			InvalidAttemptTransitionError,
		);
	});

	it('refuses to change an attempt amount or to touch a settled attempt, even by direct SQL', async () => {
		const { attempt, sessionId } = await opened(1000);
		await expect(
			client.query('UPDATE payments.payment_attempt SET amount_cents = 1 WHERE id = $1', [attempt.id]),
		).rejects.toThrow(/bound to its amount/);
		await recordProviderEvent(store, eventFor(sessionId, attempt.id));
		await expect(
			client.query(`UPDATE payments.payment_attempt SET status = 'open', settled_at = NULL WHERE id = $1`, [
				attempt.id,
			]),
		).rejects.toThrow(/final once settled/);
	});

	it('allows one credit per attempt at the schema level', async () => {
		const { attempt, sessionId } = await opened(1000);
		await recordProviderEvent(store, eventFor(sessionId, attempt.id));
		await expect(
			client.query(
				`INSERT INTO payments.contribution_credit (attempt_id, amount_cents, currency, provider_event_id) VALUES ($1, 1000, 'eur', 'evt-x')`,
				[attempt.id],
			),
		).rejects.toThrow();
	});
});
