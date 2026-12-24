import { isUniqueViolation, PG_UNIQUE_VIOLATION } from '#lib/server/db/shared/folder-tree.ts';
import { ServerError } from '#lib/server/errors/index.ts';

export type DbErrorKind =
	| 'connection'
	| 'constraint'
	| 'not_found'
	| 'timeout'
	| 'serialization'
	| 'permission'
	| 'unknown';

export class DbError extends ServerError {
	constructor(
		public readonly kind: DbErrorKind,
		message: string,
		public readonly code?: string,
	) {
		super(kind, message, code);
		this.name = 'DbError';
	}

	override toStatus(): number {
		switch (this.kind) {
			case 'connection':
				return 503;
			case 'constraint':
				return 409;
			case 'not_found':
				return 404;
			case 'timeout':
				return 504;
			case 'serialization':
				return 409;
			case 'permission':
				return 502;
			default:
				return 500;
		}
	}
}

/** User-safe message per kind — never exposes schema or constraint details. */
const SAFE_DB_MESSAGES: Record<DbErrorKind, string> = {
	connection: 'Database connection failed. Please try again later.',
	constraint: 'This operation conflicts with existing data.',
	not_found: 'The requested resource was not found.',
	timeout: 'Database request timed out. Please try again.',
	serialization: 'A concurrent update occurred. Please retry.',
	permission: 'Database access denied.',
	unknown: 'An unexpected database error occurred.',
};

export function safeDbMessage(kind: DbErrorKind): string {
	return SAFE_DB_MESSAGES[kind];
}

function classifyCode(code: string): DbErrorKind {
	if (code.startsWith('23')) return 'constraint';
	if (code.startsWith('08')) return 'connection';
	if (code === '40001' || code === '40P01') return 'serialization';
	if (code === '57014') return 'timeout';
	if (code === '42501' || code.startsWith('28')) return 'permission';
	return 'unknown';
}

/** A driver's SQLSTATE: five characters, nothing else. */
const SQLSTATE = /^[0-9A-Z]{5}$/;

/**
 * Classify an unknown error into a DbError. The driver's message is read to decide a kind but
 * never kept: it can carry the failed query and its parameters. The DbError holds the user-safe
 * message of its kind and a SQLSTATE or one of our constants as its code.
 */
export function classifyDbError(err: unknown): DbError {
	if (err instanceof DbError) return err;
	const classified = (kind: DbErrorKind, code?: string) => new DbError(kind, safeDbMessage(kind), code);

	const message = err instanceof Error ? err.message : '';
	const code = (err as { code?: unknown })?.code;

	if (typeof code === 'string' && SQLSTATE.test(code)) return classified(classifyCode(code), code);
	if (isUniqueViolation(err)) return classified('constraint', PG_UNIQUE_VIOLATION);
	if (message.includes('timeout') || message.includes('ETIMEDOUT')) return classified('timeout', 'TIMEOUT');
	if (message.includes('fetch failed') || message.includes('ECONNREFUSED')) return classified('connection', 'NETWORK');
	return classified('unknown');
}
