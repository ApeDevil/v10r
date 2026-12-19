import { sameAmount } from './amount';
import { canTransition, isSettledStatus } from './attempt-lifecycle';
import type {
	AttemptCreation,
	AttemptLimit,
	AttemptTransition,
	CheckoutBinding,
	ContributionCredit,
	EventDecision,
	EventOutcome,
	NewPaymentAttempt,
	PaymentAttempt,
	PaymentAttemptStatus,
	PaymentCurrency,
	PaymentProviderId,
	PaymentPurpose,
	PaymentStore,
	ProviderEvent,
} from './contract';

export interface PaymentSqlQueries {
	query<T>(sql: string, params?: unknown[]): Promise<{ rows: T[] }>;
	exec(sql: string): Promise<unknown>;
}

export interface PaymentSqlSession extends PaymentSqlQueries {
	transaction<T>(work: (tx: PaymentSqlQueries) => Promise<T>): Promise<T>;
}

export const PAYMENT_STORE_SCHEMA = `
CREATE SCHEMA IF NOT EXISTS payments;

CREATE TABLE IF NOT EXISTS payments.payment_attempt (
	id text PRIMARY KEY,
	owner_id text NOT NULL CHECK (length(owner_id) > 0),
	purpose text NOT NULL CHECK (purpose IN ('contribution')),
	amount_cents integer NOT NULL CHECK (amount_cents > 0),
	currency text NOT NULL CHECK (currency IN ('eur')),
	status text NOT NULL CHECK (status IN ('open', 'processing', 'paid', 'failed', 'expired')),
	provider text NOT NULL CHECK (provider IN ('stripe-sandbox')),
	request_key text,
	provider_session_id text,
	checkout_url text,
	failure_reason text,
	created_at timestamptz NOT NULL DEFAULT now(),
	settled_at timestamptz,
	UNIQUE (purpose, owner_id, request_key),
	UNIQUE (provider, provider_session_id),
	CHECK ((status IN ('paid', 'failed', 'expired')) = (settled_at IS NOT NULL))
);

CREATE INDEX IF NOT EXISTS payment_attempt_owner_created ON payments.payment_attempt (owner_id, created_at);

CREATE TABLE IF NOT EXISTS payments.provider_event (
	provider text NOT NULL,
	event_id text NOT NULL,
	event_type text NOT NULL,
	session_id text NOT NULL,
	attempt_id text REFERENCES payments.payment_attempt (id),
	outcome text NOT NULL CHECK (outcome IN ('received', 'applied', 'unchanged', 'conflict', 'mismatch', 'unknown_session')),
	received_at timestamptz NOT NULL DEFAULT now(),
	PRIMARY KEY (provider, event_id)
);

CREATE TABLE IF NOT EXISTS payments.contribution_credit (
	attempt_id text PRIMARY KEY REFERENCES payments.payment_attempt (id),
	amount_cents integer NOT NULL CHECK (amount_cents > 0),
	currency text NOT NULL,
	provider_event_id text NOT NULL,
	credited_at timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION payments.attempt_amount_is_bound() RETURNS trigger AS $$
BEGIN
	IF NEW.amount_cents <> OLD.amount_cents OR NEW.currency <> OLD.currency OR NEW.purpose <> OLD.purpose
		OR NEW.provider <> OLD.provider OR NEW.owner_id <> OLD.owner_id OR OLD.status IN ('paid', 'failed', 'expired') THEN
		RAISE EXCEPTION 'payment attempt % is bound to its amount and final once settled', OLD.id;
	END IF;
	RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS attempt_amount_is_bound ON payments.payment_attempt;
CREATE TRIGGER attempt_amount_is_bound BEFORE UPDATE ON payments.payment_attempt
	FOR EACH ROW EXECUTE FUNCTION payments.attempt_amount_is_bound();
`;

interface AttemptRow {
	id: string;
	owner_id: string;
	purpose: PaymentPurpose;
	amount_cents: number;
	currency: PaymentCurrency;
	status: PaymentAttemptStatus;
	provider: PaymentProviderId;
	request_key: string | null;
	provider_session_id: string | null;
	checkout_url: string | null;
	failure_reason: string | null;
	created_at: Date;
	settled_at: Date | null;
}

interface CreditRow {
	attempt_id: string;
	amount_cents: number;
	currency: PaymentCurrency;
	provider_event_id: string;
	credited_at: Date;
}

const ATTEMPT = 'payments.payment_attempt';

function attemptOf(row: AttemptRow): PaymentAttempt {
	return {
		id: row.id,
		ownerId: row.owner_id,
		purpose: row.purpose,
		amount: { cents: row.amount_cents, currency: row.currency },
		status: row.status,
		provider: row.provider,
		requestKey: row.request_key,
		providerSessionId: row.provider_session_id,
		checkoutUrl: row.checkout_url,
		failureReason: row.failure_reason,
		createdAt: row.created_at,
		settledAt: row.settled_at,
	};
}

export class InvalidAttemptTransitionError extends Error {
	constructor(from: PaymentAttemptStatus, to: PaymentAttemptStatus) {
		super(`payment attempt cannot move from ${from} to ${to}`);
		this.name = 'InvalidAttemptTransitionError';
	}
}

function assertTransitions(from: readonly PaymentAttemptStatus[], to: PaymentAttemptStatus) {
	for (const status of from) if (!canTransition(status, to)) throw new InvalidAttemptTransitionError(status, to);
}

async function updateStatus(
	db: PaymentSqlQueries,
	attemptId: string,
	from: readonly PaymentAttemptStatus[],
	to: PaymentAttemptStatus,
	failureReason: string | null,
): Promise<PaymentAttempt | null> {
	assertTransitions(from, to);
	const { rows } = await db.query<AttemptRow>(
		`UPDATE ${ATTEMPT}
		 SET status = $3,
		     failure_reason = COALESCE($4, failure_reason),
		     settled_at = CASE WHEN $5::boolean THEN now() ELSE NULL END
		 WHERE id = $1 AND status = ANY($2::text[])
		 RETURNING *`,
		[attemptId, [...from], to, failureReason, isSettledStatus(to)],
	);
	return rows[0] ? attemptOf(rows[0]) : null;
}

const OUTCOME_OF: Record<EventDecision['kind'], EventOutcome> = {
	transition: 'applied',
	unchanged: 'unchanged',
	conflict: 'conflict',
	mismatch: 'mismatch',
	unknown_session: 'unknown_session',
};

export async function preparePaymentStore(db: PaymentSqlQueries): Promise<void> {
	await db.exec(PAYMENT_STORE_SCHEMA);
}

export function createSqlPaymentStore(db: PaymentSqlSession): PaymentStore {
	const findAttempt = async (attemptId: string) => {
		const { rows } = await db.query<AttemptRow>(`SELECT * FROM ${ATTEMPT} WHERE id = $1`, [attemptId]);
		return rows[0] ? attemptOf(rows[0]) : null;
	};

	return {
		findAttempt,

		createAttempt(attempt: NewPaymentAttempt, attemptLimit: AttemptLimit): Promise<AttemptCreation> {
			return db.transaction(async (tx) => {
				await tx.query(`SELECT pg_advisory_xact_lock(hashtextextended($1, 0))`, [
					`payments.payment_attempt:${attempt.ownerId}`,
				]);

				if (attempt.requestKey !== null) {
					const keyed = await tx.query<AttemptRow>(
						`SELECT * FROM ${ATTEMPT} WHERE purpose = $1 AND owner_id = $2 AND request_key = $3`,
						[attempt.purpose, attempt.ownerId, attempt.requestKey],
					);
					const found = keyed.rows[0];
					if (found) {
						const prior = attemptOf(found);
						const same = sameAmount(prior.amount, attempt.amount) && prior.provider === attempt.provider;
						return { kind: same ? 'existing' : 'request_key_conflict', attempt: prior };
					}
				}

				const used = await tx.query<{ n: number }>(
					`SELECT count(*)::int AS n FROM ${ATTEMPT}
					 WHERE owner_id = $1 AND created_at > now() - make_interval(secs => $2)`,
					[attempt.ownerId, attemptLimit.windowSeconds],
				);
				if ((used.rows[0]?.n ?? 0) >= attemptLimit.attempts) return { kind: 'attempt_limit_reached' };

				const { rows } = await tx.query<AttemptRow>(
					`INSERT INTO ${ATTEMPT} (id, owner_id, purpose, amount_cents, currency, status, provider, request_key)
					 VALUES ($1, $2, $3, $4, $5, 'open', $6, $7)
					 RETURNING *`,
					[
						attempt.id,
						attempt.ownerId,
						attempt.purpose,
						attempt.amount.cents,
						attempt.amount.currency,
						attempt.provider,
						attempt.requestKey,
					],
				);
				const created = rows[0];
				if (!created) throw new Error('payment attempt insert returned no row');
				return { kind: 'created', attempt: attemptOf(created) };
			});
		},

		async bindCheckout(attemptId: string, sessionId: string, checkoutUrl: string): Promise<CheckoutBinding> {
			const { rows } = await db.query<AttemptRow>(
				`UPDATE ${ATTEMPT}
				 SET provider_session_id = $2, checkout_url = $3
				 WHERE id = $1 AND status = 'open' AND (provider_session_id IS NULL OR provider_session_id = $2)
				 RETURNING *`,
				[attemptId, sessionId, checkoutUrl],
			);
			if (rows[0]) return { kind: 'bound', attempt: attemptOf(rows[0]) };
			return { kind: 'conflict', attempt: await findAttempt(attemptId) };
		},

		transitionAttempt({ attemptId, from, to, failureReason }: AttemptTransition) {
			return updateStatus(db, attemptId, from, to, failureReason ?? null);
		},

		recordEvent(event: ProviderEvent, decide: (attempt: PaymentAttempt | null) => EventDecision) {
			return db.transaction(async (tx) => {
				const claimed = await tx.query<{ event_id: string }>(
					`INSERT INTO payments.provider_event (provider, event_id, event_type, session_id, outcome)
					 VALUES ($1, $2, $3, $4, 'received')
					 ON CONFLICT (provider, event_id) DO NOTHING
					 RETURNING event_id`,
					[event.provider, event.eventId, event.type, event.sessionId],
				);
				if (claimed.rows.length === 0) return { outcome: 'duplicate' as const };

				const { rows } = await tx.query<AttemptRow>(
					`SELECT * FROM ${ATTEMPT} WHERE provider = $1 AND provider_session_id = $2 FOR UPDATE`,
					[event.provider, event.sessionId],
				);
				let attempt = rows[0] ? attemptOf(rows[0]) : null;
				const decision = decide(attempt);
				let credited = false;

				if (decision.kind === 'transition' && attempt) {
					const moved = await updateStatus(tx, attempt.id, [decision.from], decision.to, null);
					if (!moved) throw new Error(`payment attempt ${attempt.id} left ${decision.from} under its row lock`);
					attempt = moved;
					if (moved.status === 'paid') {
						const credit = await tx.query(
							`INSERT INTO payments.contribution_credit (attempt_id, amount_cents, currency, provider_event_id)
							 VALUES ($1, $2, $3, $4)
							 ON CONFLICT (attempt_id) DO NOTHING
							 RETURNING attempt_id`,
							[moved.id, moved.amount.cents, moved.amount.currency, event.eventId],
						);
						credited = credit.rows.length === 1;
					}
				}

				const outcome = OUTCOME_OF[decision.kind];
				await tx.query(
					`UPDATE payments.provider_event SET outcome = $3, attempt_id = $4 WHERE provider = $1 AND event_id = $2`,
					[event.provider, event.eventId, outcome, attempt?.id ?? null],
				);
				return { outcome, attemptId: attempt?.id ?? null, status: attempt?.status ?? null, credited };
			});
		},

		async findCredit(attemptId: string): Promise<ContributionCredit | null> {
			const { rows } = await db.query<CreditRow>(`SELECT * FROM payments.contribution_credit WHERE attempt_id = $1`, [
				attemptId,
			]);
			const row = rows[0];
			if (!row) return null;
			return {
				attemptId: row.attempt_id,
				amount: { cents: row.amount_cents, currency: row.currency },
				providerEventId: row.provider_event_id,
				creditedAt: row.credited_at,
			};
		},
	};
}
