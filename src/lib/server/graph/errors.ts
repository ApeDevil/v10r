import { ServerError } from '#lib/server/errors/index.ts';

export type Neo4jErrorKind =
	| 'authentication'
	| 'http'
	| 'syntax'
	| 'constraint'
	| 'unavailable'
	| 'timeout'
	/** A response without the shape the statement must return: never read as an empty result. */
	| 'malformed'
	/** A write statement not dispatched: its authorization window (the write lease) had ended. */
	| 'write_window_closed'
	| 'unknown';

export class Neo4jError extends ServerError {
	constructor(
		public readonly kind: Neo4jErrorKind,
		message: string,
		public readonly code?: string,
		/**
		 * Whether the statement is known to have ended: the server answered (an error in its
		 * response rolls the auto-commit transaction back), or the statement was never sent. False
		 * when the answer was lost (a client timeout, a dropped connection, a gateway error): the
		 * statement may still be running, and may still commit (R-1).
		 */
		public readonly answered = false,
	) {
		super(kind, message, code);
		this.name = 'Neo4jError';
	}

	override toStatus(): number {
		switch (this.kind) {
			case 'authentication':
				return 502;
			case 'http':
				return 502;
			case 'syntax':
				return 400;
			case 'constraint':
				return 409;
			case 'unavailable':
				return 503;
			case 'timeout':
				return 504;
			case 'malformed':
				return 502;
			case 'write_window_closed':
				return 409;
			default:
				return 500;
		}
	}
}

/**
 * Client-safe message per kind — the Neo4j mirror of `safeDbMessage`.
 *
 * A driver message can carry fragments of the Cypher that produced it, i.e.
 * label and property names. The Postgres path already launders its errors this
 * way; the graph path was returning `err.message` verbatim to the client.
 */
const SAFE_GRAPH_MESSAGES: Record<Neo4jErrorKind, string> = {
	authentication: 'Graph database access denied.',
	http: 'The graph database is unreachable.',
	syntax: 'The graph query was rejected.',
	constraint: 'A graph constraint prevented this change.',
	unavailable: 'The graph database is temporarily unavailable. Please retry.',
	timeout: 'The graph query took too long. Please retry.',
	malformed: 'The graph database returned an unexpected response.',
	write_window_closed: 'The graph write was stopped because its time ran out. Please retry.',
	unknown: 'An unexpected graph database error occurred.',
};

/** Get a user-safe message that won't leak query or schema details. */
export function safeGraphMessage(kind: Neo4jErrorKind): string {
	return SAFE_GRAPH_MESSAGES[kind];
}

/** Classify a Neo4j error code into a kind */
export function classifyGraphError(code: string): Neo4jErrorKind {
	if (code.startsWith('Neo.ClientError.Security')) return 'authentication';
	if (code.startsWith('Neo.ClientError.Statement')) return 'syntax';
	if (code.startsWith('Neo.ClientError.Schema.ConstraintValidationFailed')) return 'constraint';
	if (code.startsWith('Neo.TransientError')) return 'unavailable';
	// The server ended the transaction at its execution bound and rolled it back.
	if (code.startsWith('Neo.ClientError.Transaction.TransactionTimedOut')) return 'timeout';
	return 'unknown';
}
