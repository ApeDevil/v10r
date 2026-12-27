import { createHash, randomUUID } from 'node:crypto';
import { type SQL, sql } from 'drizzle-orm';
import type { DbHandle } from '#lib/server/db/index.ts';
import { rowsOf } from '#lib/server/db/rows.ts';
import type { BoundRequest } from '#lib/state/bound-request.ts';

export const PROTECTION_WINDOW = '24 hours';
export const CLOCK_TOLERANCE = '5 minutes';

export const REPLAY_TABLES = `
CREATE SCHEMA replay;

CREATE TABLE replay.note (
	id uuid PRIMARY KEY,
	account_id text NOT NULL,
	title text NOT NULL
);

CREATE TABLE replay.create_receipt (
	account_id text NOT NULL,
	idempotency_key uuid NOT NULL,
	body_hash bytea NOT NULL,
	note_id uuid NOT NULL,
	expires_at timestamptz NOT NULL,
	PRIMARY KEY (account_id, idempotency_key)
);

CREATE INDEX create_receipt_expiry ON replay.create_receipt (expires_at);
`;

export interface NoteDraft {
	title: string;
	/** Set once, when the person asks for the note. It lies in the bound body, so no retry can renew it. */
	issuedAt: string;
}

export type CreateRefusal = 'other-body' | 'expired' | 'issued-in-the-future';

/** Thrown inside the transaction, so a refused attempt leaves no receipt behind. */
export class CreateRefusedError extends Error {
	constructor(readonly reason: CreateRefusal) {
		super(reason);
	}
}

export interface CreateAnswer {
	noteId: string;
	repeated: boolean;
	noteExists: boolean;
}

interface ClaimedReceipt {
	noteId: string;
	sameBody: boolean;
	expired: boolean;
	issuedInTheFuture: boolean;
}

const hashOf = (body: string) => createHash('sha256').update(body).digest('hex');

/**
 * `clock` has to be read when the row is reached, not when the transaction began: the claim can
 * wait for another transaction past the moment the request expires.
 */
export function noteStore(db: DbHandle, clock: () => SQL = () => sql`clock_timestamp()`) {
	return {
		async create(accountId: string, { idempotencyKey, body }: BoundRequest): Promise<CreateAnswer> {
			const { title, issuedAt } = JSON.parse(body) as NoteDraft;
			const newNoteId = randomUUID();
			return db.transaction(
				async (tx) => {
					const [receipt] = rowsOf<ClaimedReceipt>(
						await tx.execute(sql`
							INSERT INTO replay.create_receipt AS receipt (account_id, idempotency_key, body_hash, note_id, expires_at)
							VALUES (
								${accountId}, ${idempotencyKey}, decode(${hashOf(body)}, 'hex'), ${newNoteId},
								${issuedAt}::timestamptz + ${PROTECTION_WINDOW}::interval
							)
							ON CONFLICT (account_id, idempotency_key) DO UPDATE SET note_id = receipt.note_id
							RETURNING
								note_id AS "noteId",
								body_hash = decode(${hashOf(body)}, 'hex') AS "sameBody",
								expires_at <= ${clock()} AS expired,
								expires_at > ${clock()} + ${PROTECTION_WINDOW}::interval + ${CLOCK_TOLERANCE}::interval
									AS "issuedInTheFuture"`),
					);
					if (!receipt.sameBody) throw new CreateRefusedError('other-body');
					if (receipt.expired) throw new CreateRefusedError('expired');
					if (receipt.issuedInTheFuture) throw new CreateRefusedError('issued-in-the-future');

					if (receipt.noteId === newNoteId) {
						await tx.execute(
							sql`INSERT INTO replay.note (id, account_id, title) VALUES (${newNoteId}, ${accountId}, ${title})`,
						);
						return { noteId: newNoteId, repeated: false, noteExists: true };
					}
					const existing = rowsOf(await tx.execute(sql`SELECT 1 FROM replay.note WHERE id = ${receipt.noteId}`));
					return { noteId: receipt.noteId, repeated: true, noteExists: existing.length === 1 };
				},
				{ isolationLevel: 'read committed' },
			);
		},

		async remove(accountId: string, noteId: string): Promise<void> {
			await db.execute(sql`DELETE FROM replay.note WHERE id = ${noteId} AND account_id = ${accountId}`);
		},

		async pruneReceipts(): Promise<number> {
			return rowsOf(
				await db.execute(sql`DELETE FROM replay.create_receipt WHERE expires_at <= ${clock()} RETURNING note_id`),
			).length;
		},
	};
}
