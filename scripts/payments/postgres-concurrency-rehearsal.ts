import { SQL } from 'bun';
import type {
	PaymentAttemptStatus,
	PaymentProvider,
	PaymentStore,
	ProviderEvent,
} from '#lib/server/payments/contract.ts';
import {
	expireAttempt,
	readAttempt,
	recordProviderEvent,
	startContribution,
} from '#lib/server/payments/contribution.ts';
import {
	createSqlPaymentStore,
	type PaymentSqlQueries,
	type PaymentSqlSession,
	preparePaymentStore,
} from '#lib/server/payments/sql-payment-store.ts';

const LOOPBACK = new Set(['127.0.0.1', 'localhost', '[::1]']);
const CONNECTIONS = 16;

const address = process.argv[2] ?? '';
const parsed = URL.canParse(address) ? new URL(address) : null;
if (!parsed || !LOOPBACK.has(parsed.hostname)) {
	console.error('usage: bun scripts/payments/postgres-concurrency-rehearsal.ts postgres://user@127.0.0.1:port/db');
	console.error('Only a disposable loopback Postgres: the run drops and recreates the payments schema.');
	process.exit(2);
}

const sql = new SQL({ url: address, max: CONNECTIONS });
let open = 0;
let peakOpen = 0;

function queriesOf(runner: SQL | Bun.SQL.TransactionSQL): PaymentSqlQueries {
	return {
		async query<T>(text: string, params: unknown[] = []) {
			return { rows: (await runner.unsafe(text, params as never[])) as T[] };
		},
		exec: (text: string) => runner.unsafe(text),
	};
}

const session: PaymentSqlSession = {
	...queriesOf(sql),
	transaction: (work) =>
		sql.begin(async (tx) => {
			open += 1;
			peakOpen = Math.max(peakOpen, open);
			try {
				return await work(queriesOf(tx));
			} finally {
				open -= 1;
			}
		}),
};

await sql.unsafe('DROP SCHEMA IF EXISTS payments CASCADE');
await preparePaymentStore(session);
const store: PaymentStore = createSqlPaymentStore(session);

const provider: PaymentProvider = {
	id: 'stripe-sandbox',
	async startCheckout(request) {
		return {
			ok: true,
			sessionId: `cs_test_${request.idempotencyKey}`,
			checkoutUrl: `https://checkout.invalid/${request.idempotencyKey}`,
		};
	},
};

const ROOMY = { attempts: 100_000, windowSeconds: 3600 };

async function checkout(ownerId = 'owner-a') {
	const start = await startContribution({ store, provider, attemptLimit: ROOMY }, { ownerId, cents: 1000 });
	if (start.kind !== 'redirect') throw new Error(`expected a redirect, got ${start.kind}`);
	return { attemptId: start.attemptId, sessionId: `cs_test_${start.attemptId}` };
}

type Kind = 'paid' | 'pending' | 'settled' | 'declined' | 'expired';

function event(target: { attemptId: string; sessionId: string }, kind: Kind, eventId: string): ProviderEvent {
	const shape: Record<Kind, Pick<ProviderEvent, 'type' | 'paymentStatus'>> = {
		paid: { type: 'checkout_completed', paymentStatus: 'paid' },
		pending: { type: 'checkout_completed', paymentStatus: 'unpaid' },
		settled: { type: 'checkout_async_payment_succeeded', paymentStatus: 'paid' },
		declined: { type: 'checkout_async_payment_failed', paymentStatus: 'unpaid' },
		expired: { type: 'checkout_expired', paymentStatus: 'unpaid' },
	};
	return {
		provider: 'stripe-sandbox',
		eventId,
		sessionId: target.sessionId,
		attemptId: target.attemptId,
		amount: { cents: 1000, currency: 'eur' },
		livemode: false,
		...shape[kind],
	};
}

async function falseOrDuplicateCredits(): Promise<number> {
	const rows = await sql.unsafe(
		`SELECT a.id FROM payments.payment_attempt a
		 LEFT JOIN payments.contribution_credit c ON c.attempt_id = a.id
		 WHERE (a.status = 'paid') <> (c.attempt_id IS NOT NULL)
		    OR c.amount_cents <> a.amount_cents OR c.currency <> a.currency`,
	);
	return rows.length;
}

const results: { scenario: string; passed: boolean; detail: string }[] = [];

function check(scenario: string, passed: boolean, detail: string) {
	results.push({ scenario, passed, detail });
}

{
	const target = await checkout();
	const copies = await Promise.all(
		Array.from({ length: 32 }, () => recordProviderEvent(store, event(target, 'paid', 'evt_one'))),
	);
	const applied = copies.filter((r) => r.outcome === 'applied').length;
	const duplicate = copies.filter((r) => r.outcome === 'duplicate').length;
	check(
		'32 simultaneous copies of one paid event',
		applied === 1 && duplicate === 31,
		`applied ${applied}, duplicate ${duplicate}`,
	);
}

{
	const target = await checkout();
	const deliveries = await Promise.all(
		Array.from({ length: 24 }, (_, index) =>
			recordProviderEvent(
				store,
				event(target, index % 2 === 0 ? 'paid' : 'settled', index % 2 === 0 ? 'evt_c' : 'evt_s'),
			),
		),
	);
	const credited = deliveries.filter((r) => 'credited' in r && r.credited).length;
	check('12 copies each of two events reporting one payment', credited === 1, `credited ${credited}`);
}

{
	let rounds = 0;
	let consistent = 0;
	for (let round = 0; round < 50; round += 1) {
		const target = await checkout();
		const kinds: Kind[] = round % 2 === 0 ? ['paid', 'declined', 'expired'] : ['expired', 'declined', 'paid'];
		const outcomes = await Promise.all(
			kinds.map((kind) => recordProviderEvent(store, event(target, kind, `evt_${round}_${kind}`))),
		);
		const applied = outcomes.filter((r) => r.outcome === 'applied').length;
		rounds += 1;
		if (applied === 1) consistent += 1;
	}
	check(
		'50 races of payment, failure and expiry on one attempt',
		consistent === rounds,
		`${consistent}/${rounds} settled exactly once`,
	);
}

{
	let mixed = 0;
	for (let round = 0; round < 50; round += 1) {
		const target = await checkout();
		const [recorded, expired] = await Promise.all([
			recordProviderEvent(store, event(target, 'paid', `evt_x${round}`)),
			expireAttempt(store, target.attemptId),
		]);
		const status = (await readAttempt(store, target.attemptId))?.status as PaymentAttemptStatus;
		const coherent = expired
			? status === 'expired' && recorded.outcome === 'conflict'
			: status === 'paid' && 'credited' in recorded && recorded.credited;
		if (coherent) mixed += 1;
	}
	check('50 races of a local expiry and a payment', mixed === 50, `${mixed}/50 coherent`);
}

{
	const owner = 'owner-limit';
	const limit = { attempts: 3, windowSeconds: 3600 };
	await startContribution({ store, provider, attemptLimit: limit }, { ownerId: owner, cents: 1000 });
	await startContribution({ store, provider, attemptLimit: limit }, { ownerId: owner, cents: 1000 });
	const starts = await Promise.all(
		Array.from({ length: 12 }, () =>
			startContribution({ store, provider, attemptLimit: limit }, { ownerId: owner, cents: 1000 }),
		),
	);
	const admitted = starts.filter((s) => s.kind === 'redirect').length;
	check('12 simultaneous starts at the last free slot', admitted === 1, `admitted ${admitted}`);
}

{
	const kinds: Kind[] = ['paid', 'pending', 'settled', 'declined', 'expired'];
	const targets = await Promise.all(Array.from({ length: 40 }, (_, index) => checkout(`owner-${index % 4}`)));
	const deliveries = targets.flatMap((target, index) =>
		[...kinds, ...kinds, ...kinds].map(
			(kind) => () => recordProviderEvent(store, event(target, kind, `evt_m${index}_${kind}`)),
		),
	);
	deliveries.sort(() => Math.random() - 0.5);
	const outcomes = await Promise.all(deliveries.map((run) => run()));
	const duplicates = outcomes.filter((r) => r.outcome === 'duplicate').length;
	const [{ n: events }] = await sql.unsafe(
		"SELECT count(*)::int AS n FROM payments.provider_event WHERE event_id LIKE 'evt_m%'",
	);
	check(
		'600 shuffled deliveries (5 events x 3 copies x 40 attempts) at once',
		duplicates === 400 && events === 200,
		`duplicates ${duplicates}, recorded events ${events}`,
	);
}

const broken = await falseOrDuplicateCredits();
check(
	'no credit without a paid attempt, none for a paid attempt missing, amounts equal',
	broken === 0,
	`${broken} rows`,
);
const [{ server }] = await sql.unsafe('SELECT version() AS server');
await sql.close();

console.log(
	`# Payment store under real Postgres concurrency\n\nServer: ${server}\nPool: ${CONNECTIONS} connections, peak ${peakOpen} transactions open at once\n`,
);
for (const { scenario, passed, detail } of results) console.log(`- ${passed ? 'PASS' : 'FAIL'} ${scenario}: ${detail}`);
process.exit(results.every((r) => r.passed) ? 0 : 1);
