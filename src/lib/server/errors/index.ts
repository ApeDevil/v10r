/**
 * Base error class for all server-side domain errors.
 *
 * Every domain module (AI, Auth, Cache, Graph, Retrieval, Store) extends this
 * with its own `kind` discriminant. Provides a uniform interface for:
 * - HTTP status mapping via `toStatus()`
 * - Structured logging via `toJSON()`
 * - Type narrowing via `instanceof ServerError`
 */
export class ServerError extends Error {
	constructor(
		public readonly kind: string,
		message: string,
		public readonly code?: string,
	) {
		super(message);
		this.name = 'ServerError';
	}

	/** Map this error to an HTTP status code. Override in subclasses. */
	toStatus(): number {
		return 500;
	}

	/** Structured representation for logging / JSON responses. */
	toJSON() {
		return {
			name: this.name,
			kind: this.kind,
			message: this.message,
			code: this.code,
			status: this.toStatus(),
		};
	}
}

/**
 * Safe error diagnostics: what a log line, a trace or a persisted record may say about a failure.
 *
 * An error that crossed a boundary (a provider SDK, a database driver, a peer, `fetch`) carries
 * external data: the provider's prose, response bodies, request headers and URLs, nested causes.
 * Any of it can echo a credential. So a diagnostic is BUILT from explicitly permitted fields, never
 * filtered out of the error: the type (from a closed set), our own kind and code, a numeric status,
 * the cause chain's types, and the caller's own identifiers. The message, body, headers, URL and
 * arbitrary properties of an error are never read here; no pattern-based redaction is relied on.
 *
 * Classification (which may read the message to decide a kind) stays with each domain's
 * classifier (`classifyAiError`, `classifyDbError`); only its result enters a diagnostic.
 */

/** What may be said about one failure. Every field is either ours or a closed shape. */
export interface ErrorDiagnostic {
	/** The error's type: a known built-in or library name, our own class, or `Error`/`non-error`. */
	readonly type: string;
	/** Our domain discriminant (`ServerError.kind`) — set only by our code. */
	readonly kind?: string;
	/** A code of a closed shape: SQLSTATE, a Node errno (`ECONNRESET`), or our upper-case constants. */
	readonly code?: string;
	/** An HTTP status, when the error carries one. */
	readonly status?: number;
	/** Types of the nested causes, outermost first (at most five). */
	readonly causes?: readonly string[];
}

/** Error types whose NAME is safe to report (never their message). */
const KNOWN_TYPES = new Set([
	'Error',
	'TypeError',
	'RangeError',
	'ReferenceError',
	'SyntaxError',
	'EvalError',
	'URIError',
	'AggregateError',
	'AbortError',
	'TimeoutError',
	'DOMException',
	'DrizzleQueryError',
	'DrizzleError',
	'NeonDbError',
	'PostgresError',
	'FetchError',
	'ZodError',
]);

/** Our own class names: `ServerError` subclasses name themselves in code. */
const OWN_TYPE = /^[A-Z][A-Za-z]{0,39}Error$/;
/** Codes of a closed shape: SQLSTATE (`23505`), errno (`ECONNREFUSED`), our constants (`CONTEXT_LENGTH`), a status. */
const SAFE_CODE = /^(?:[0-9A-Z]{5}|E[A-Z]{2,15}|[A-Z][A-Z_]{1,31}|[1-5][0-9]{2})$/;
/** An identifier the CALLER passes (provider id, request id, operation): our own values, still shape-checked. */
const SAFE_FIELD = /^[\w.:/-]{1,80}$/;

const MAX_CAUSES = 5;
/** One V8 stack frame: `    at name (file:line:col)` or `    at file:line:col`. */
const FRAME = /^\s+at [^\n]*:\d+:\d+\)?$/;

function own(value: object, key: string): unknown {
	try {
		return Object.hasOwn(value, key) || key in value ? (value as Record<string, unknown>)[key] : undefined;
	} catch {
		return undefined;
	}
}

/** The reportable type of one value, from a closed set; extra names a caller trusts (an SDK's own). */
export function errorType(value: unknown, trusted?: (name: string, value: Error) => boolean): string {
	if (!(value instanceof Error)) return value === null || typeof value !== 'object' ? 'non-error' : 'error-like';
	const name = typeof value.name === 'string' ? value.name : '';
	if (value instanceof ServerError && OWN_TYPE.test(name)) return name;
	if (KNOWN_TYPES.has(name)) return name;
	if (trusted?.(name, value)) return name;
	return 'Error';
}

function statusOf(value: unknown): number | undefined {
	if (value instanceof ServerError) return value.toStatus();
	if (value === null || typeof value !== 'object') return undefined;
	const status = own(value, 'statusCode') ?? own(value, 'status');
	return typeof status === 'number' && Number.isInteger(status) && status >= 100 && status <= 599 ? status : undefined;
}

function codeOf(value: unknown): string | undefined {
	if (value === null || typeof value !== 'object') return undefined;
	const code = own(value, 'code');
	return typeof code === 'string' && SAFE_CODE.test(code) ? code : undefined;
}

/**
 * The diagnostic of a failure: built from permitted fields only. `trusted` admits extra type
 * names (the AI layer passes the AI SDK's `AI_*` names); the cause chain is followed through
 * `cause` only, never through arbitrary properties.
 */
export function errorDiagnostic(error: unknown, trusted?: (name: string, value: Error) => boolean): ErrorDiagnostic {
	const causes: string[] = [];
	let cause = error instanceof Error ? own(error, 'cause') : undefined;
	const seen = new Set<unknown>([error]);
	while (cause !== undefined && cause !== null && causes.length < MAX_CAUSES && !seen.has(cause)) {
		seen.add(cause);
		causes.push(errorType(cause, trusted));
		cause = cause instanceof Error ? own(cause, 'cause') : undefined;
	}
	const kind = error instanceof ServerError && SAFE_FIELD.test(error.kind) ? error.kind : undefined;
	const status = statusOf(error);
	const code = codeOf(error);
	return {
		type: errorType(error, trusted),
		...(kind ? { kind } : {}),
		...(code ? { code } : {}),
		...(status !== undefined ? { status } : {}),
		...(causes.length > 0 ? { causes } : {}),
	};
}

/** Fields the caller adds to a log line: its own identifiers and decisions. */
export type DiagnosticContext = Readonly<Record<string, string | number | boolean | null | undefined>>;

/**
 * One log line's worth: `key=value` pairs of the diagnostic and the caller's context. A context
 * value that is not a plain identifier, number or boolean is written as `?` — the caller's fields
 * are ours, but a shape check keeps an accidental external string out.
 */
export function formatDiagnostic(diagnostic: ErrorDiagnostic, context: DiagnosticContext = {}): string {
	const pairs: string[] = [];
	for (const [key, value] of Object.entries(context)) {
		if (value === undefined) continue;
		const safe =
			value === null || typeof value === 'number' || typeof value === 'boolean'
				? String(value)
				: SAFE_FIELD.test(value)
					? value
					: '?';
		pairs.push(`${key}=${safe}`);
	}
	pairs.push(`type=${diagnostic.type}`);
	if (diagnostic.kind) pairs.push(`kind=${diagnostic.kind}`);
	if (diagnostic.code) pairs.push(`code=${diagnostic.code}`);
	if (diagnostic.status !== undefined) pairs.push(`status=${diagnostic.status}`);
	if (diagnostic.causes) pairs.push(`causes=${diagnostic.causes.join('>')}`);
	return pairs.join(' ');
}

/** The usual call: a failure as one safe log line. */
export function describeFailure(error: unknown, context?: DiagnosticContext): string {
	return formatDiagnostic(errorDiagnostic(error), context);
}

/**
 * A stack trace's frames without its first line (`Name: message`), so a log keeps where it
 * happened and drops what an external error said. Frames are code locations.
 */
export function stackFrames(error: unknown): string | undefined {
	if (!(error instanceof Error) || typeof error.stack !== 'string') return undefined;
	// The header is `Name: message` and the message may span lines: cut it off exactly, then keep frames.
	let header = '';
	try {
		header = error.message ? `${error.name}: ${error.message}` : error.name;
	} catch {
		return undefined;
	}
	const body = error.stack.startsWith(header) ? error.stack.slice(header.length) : '';
	const frames = body.split('\n').filter((line) => FRAME.test(line));
	return frames.length > 0 ? frames.join('\n') : undefined;
}
