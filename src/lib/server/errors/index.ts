// Relative, not `#lib/…`: the bare-Bun scripts reach this module and resolve no aliases.
import { containsSecretShape } from '../../security/credential-shapes';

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

	/**
	 * What `JSON.stringify` of this error says: the same permitted fields as `errorDiagnostic`,
	 * never the message. A message may embed external text (a key, a file type, a provider's
	 * words); responses carry their own mapped copy (`safeAiMessage`, `safeDbMessage`).
	 */
	toJSON() {
		return errorDiagnostic(this);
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
/** Our kinds are lower-case literals of each domain's kind union, set in code. */
const OWN_KIND = /^[a-z][a-z0-9_]{0,39}$/;
/** Our codes are upper-case constants set in code (`EMPTY_ANSWER`) or a classified SQLSTATE. */
const OWN_CODE = /^[A-Z0-9][A-Z0-9_]{1,39}$/;

/**
 * A foreign error's code is reported only when it is RECOGNIZED, never because it has a
 * plausible shape: a SQLSTATE from a database driver's own error type, or one of the listed
 * system and fetch codes. Anything else (an SDK's free-form code, a value that merely looks
 * like a constant) is dropped.
 */
const DRIVER_TYPES = new Set(['DrizzleQueryError', 'NeonDbError', 'PostgresError', 'DatabaseError']);
/** SQLSTATE classes (PostgreSQL, Appendix A). */
const SQLSTATE_CLASSES = new Set([
	'00',
	'01',
	'02',
	'03',
	'08',
	'09',
	'0A',
	'0B',
	'0F',
	'0L',
	'0P',
	'0Z',
	'20',
	'21',
	'22',
	'23',
	'24',
	'25',
	'26',
	'27',
	'28',
	'2B',
	'2D',
	'2F',
	'34',
	'38',
	'39',
	'3B',
	'3D',
	'3F',
	'40',
	'42',
	'44',
	'53',
	'54',
	'55',
	'57',
	'58',
	'72',
	'F0',
	'HV',
	'P0',
	'XX',
]);
const SQLSTATE = /^[0-9A-Z]{5}$/;
/** Node system errors, DNS and undici (fetch) codes an outbound call may fail with. */
const SYSTEM_CODES = new Set([
	'ECONNRESET',
	'ECONNREFUSED',
	'ECONNABORTED',
	'ETIMEDOUT',
	'EPIPE',
	'EHOSTUNREACH',
	'ENETUNREACH',
	'ENETDOWN',
	'EADDRINUSE',
	'EADDRNOTAVAIL',
	'ENOTFOUND',
	'EAI_AGAIN',
	'EAI_FAIL',
	'ENOENT',
	'EACCES',
	'EPERM',
	'EEXIST',
	'EISDIR',
	'ENOTDIR',
	'EMFILE',
	'ENOSPC',
	'EPROTO',
	'ERR_TLS_CERT_ALTNAME_INVALID',
	'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
	'CERT_HAS_EXPIRED',
	'UND_ERR_CONNECT_TIMEOUT',
	'UND_ERR_HEADERS_TIMEOUT',
	'UND_ERR_BODY_TIMEOUT',
	'UND_ERR_SOCKET',
	'UND_ERR_ABORTED',
	'UND_ERR_CLOSED',
	'UND_ERR_RESPONSE_STATUS_CODE',
	'ABORT_ERR',
	'ERR_INVALID_URL',
]);

const MAX_CAUSES = 5;
const MAX_FRAMES = 20;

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

/** A code we may report: ours, a driver's SQLSTATE, or a listed system code. */
function codeOf(value: unknown, type: string): string | undefined {
	if (value === null || typeof value !== 'object') return undefined;
	const code = own(value, 'code');
	if (typeof code !== 'string') return undefined;
	if (value instanceof ServerError) return OWN_CODE.test(code) ? code : undefined;
	if (DRIVER_TYPES.has(type) && SQLSTATE.test(code) && SQLSTATE_CLASSES.has(code.slice(0, 2))) return code;
	return SYSTEM_CODES.has(code) ? code : undefined;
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
	const type = errorType(error, trusted);
	// A wrapper (Drizzle around the pg driver) often carries no code of its own: the first
	// recognized code down the cause chain is the failure's code.
	let code = codeOf(error, type);
	while (cause !== undefined && cause !== null && causes.length < MAX_CAUSES && !seen.has(cause)) {
		seen.add(cause);
		const causeType = errorType(cause, trusted);
		causes.push(causeType);
		code ??= codeOf(cause, causeType);
		cause = cause instanceof Error ? own(cause, 'cause') : undefined;
	}
	const kind = error instanceof ServerError && OWN_KIND.test(error.kind) ? error.kind : undefined;
	const status = statusOf(error);
	return {
		type,
		...(kind ? { kind } : {}),
		...(code ? { code } : {}),
		...(status !== undefined ? { status } : {}),
		...(causes.length > 0 ? { causes } : {}),
	};
}

/** Fields the caller adds to a log line: its own identifiers and decisions. */
export type DiagnosticContext = Readonly<Record<string, string | number | boolean | null | undefined>>;

/**
 * An identifier the CALLER owns (a provider id, a request id, a document id, an operation).
 * The context is ours, but a value is still checked: a plain identifier with no scheme, and no
 * credential format or secret-length run in it (`credential-shapes`). Anything else becomes `?`.
 */
const OWNED_IDENTIFIER = /^[A-Za-z0-9][\w.:/@-]{0,79}$/;

function ownedIdentifier(value: string): boolean {
	return OWNED_IDENTIFIER.test(value) && !value.includes('://') && !containsSecretShape(value);
}

/**
 * One log line's worth: `key=value` pairs of the diagnostic and the caller's context. A context
 * value that is not an owned identifier, number or boolean is written as `?`; a key that is not
 * an identifier is dropped.
 */
export function formatDiagnostic(diagnostic: ErrorDiagnostic, context: DiagnosticContext = {}): string {
	const pairs: string[] = [];
	for (const [key, value] of Object.entries(context)) {
		if (value === undefined || !/^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(key)) continue;
		const safe =
			value === null || typeof value === 'number' || typeof value === 'boolean'
				? String(value)
				: ownedIdentifier(value)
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
 * Where a failure happened, as TRUSTED code locations only. A frame is kept when it points into
 * this deployment's own code or the runtime: a `node:` module, or a source file under the
 * application root (`process.cwd()`), written relative to that root. The function name must be
 * an identifier path. Everything else is dropped — a frame-shaped line is not trusted for its
 * shape: a library may rebuild `stack` from a cause's message, and a message can be written to
 * look like `at x (/srv/app/<secret>.js:1:1)`, so a kept frame is also credential-checked.
 */
const FRAME = /^\s+at (?:(?<fn>(?:async |new )?[\w$.<>[\] ]{1,120}) \()?(?<loc>[^\s()]+):(?<line>\d+):(?<col>\d+)\)?$/;
const CODE_FILE = /^[\w@+.-]+(?:\/[\w@+.-]+)*\.(?:[cm]?js|ts|svelte)$/;

function trustedLocation(location: string, root: string): string | undefined {
	if (/^node:[\w/]+$/.test(location)) return location;
	const path = location.startsWith('file://') ? location.slice('file://'.length) : location;
	if (!root || !path.startsWith(`${root}/`)) return undefined;
	const relative = path.slice(root.length + 1);
	return CODE_FILE.test(relative) && !containsSecretShape(relative) ? relative : undefined;
}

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
	const root = typeof process === 'undefined' ? '' : process.cwd();
	const frames: string[] = [];
	for (const line of body.split('\n')) {
		const match = FRAME.exec(line);
		if (!match?.groups) continue;
		const location = trustedLocation(match.groups.loc ?? '', root);
		if (!location) continue;
		const fn = match.groups.fn;
		if (fn && containsSecretShape(fn)) continue;
		frames.push(`    at ${fn ? `${fn} (` : ''}${location}:${match.groups.line}:${match.groups.col}${fn ? ')' : ''}`);
		if (frames.length === MAX_FRAMES) break;
	}
	return frames.length > 0 ? frames.join('\n') : undefined;
}

/**
 * Repeated failure: a failure that can happen on every request is logged once per instance per
 * minute, with the number of times it was not logged.
 *
 * When a dependency is down (Redis over its quota, Neon unreachable) every request that touches it
 * fails the same way. A line per request is a log flood exactly when the site is under the most
 * load, and where log volume is metered it is a second bill for the same outage
 * (docs/stack/ops/cost-safety.md, rule 7). One line a minute says the same thing.
 *
 * Counted in this process: a shared counter would be one more call to the service that is down.
 */

/** How long one channel stays quiet after it logged. */
export const REPEATED_FAILURE_INTERVAL_MS = 60_000;

/** Channels are fixed strings in code; the cap only keeps a mistake from growing without end. */
const MAX_CHANNELS = 200;

const channels = new Map<string, { loggedAt: number; suppressed: number }>();

/**
 * Log `describe()` on `channel` unless the channel logged within the interval. `describe` runs only
 * when a line is written, so a suppressed failure costs a map lookup. Returns whether it logged.
 */
export function logRepeatedFailure(channel: string, describe: () => string, now: number = Date.now()): boolean {
	const seen = channels.get(channel);
	if (seen && now - seen.loggedAt < REPEATED_FAILURE_INTERVAL_MS) {
		seen.suppressed++;
		return false;
	}
	const suppressed = seen?.suppressed ?? 0;
	channels.delete(channel);
	channels.set(channel, { loggedAt: now, suppressed: 0 });
	while (channels.size > MAX_CHANNELS) {
		const oldest = channels.keys().next();
		if (oldest.done) break;
		channels.delete(oldest.value);
	}
	console.error(`${describe()}${suppressed > 0 ? ` (${suppressed} more since the last line)` : ''}`);
	return true;
}

/** Tests only: forget every channel. */
export function resetRepeatedFailures(): void {
	channels.clear();
}
