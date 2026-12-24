import { ServerError } from '#lib/server/errors/index.ts';

export type StoreErrorKind =
	| 'credentials'
	| 'not_found'
	| 'forbidden'
	| 'timeout'
	| 'limit'
	| 'unavailable'
	| 'unknown';

export class StoreError extends ServerError {
	constructor(
		public readonly kind: StoreErrorKind,
		message: string,
		public readonly code?: string,
	) {
		super(kind, message, code);
		this.name = 'StoreError';
	}

	override toStatus(): number {
		switch (this.kind) {
			case 'credentials':
				return 502;
			case 'not_found':
				return 404;
			case 'forbidden':
				return 403;
			case 'timeout':
				return 504;
			case 'limit':
				return 429;
			case 'unavailable':
				return 503;
			default:
				return 500;
		}
	}
}

const NO_ANSWER_CODES = new Set([
	'ECONNRESET',
	'ECONNREFUSED',
	'EPIPE',
	'EHOSTUNREACH',
	'ENETUNREACH',
	'ENOTFOUND',
	'EAI_AGAIN',
]);

const OUTAGE_MESSAGES = {
	timeout: 'Object storage did not answer in time.',
	unavailable: 'Object storage is not available.',
} as const;

function outage(kind: keyof typeof OUTAGE_MESSAGES, code: string): StoreError {
	return new StoreError(kind, OUTAGE_MESSAGES[kind], code || undefined);
}

export function classifyS3Error(err: unknown): StoreError {
	if (err instanceof StoreError) return err;

	const name = (err as { name?: string })?.name ?? '';
	const code =
		(err as { Code?: string })?.Code ??
		(err as { $metadata?: { httpStatusCode?: number } })?.$metadata?.httpStatusCode?.toString() ??
		'';
	const message = err instanceof Error ? err.message : 'Unknown storage error';

	if (name === 'NoSuchKey' || name === 'NotFound' || code === '404') {
		return new StoreError('not_found', message, name);
	}
	if (name === 'NoSuchBucket' || name === 'InvalidAccessKeyId' || code === '401' || code === '403') {
		return new StoreError('credentials', message, name);
	}
	if (name === 'AccessDenied' || name === 'SignatureDoesNotMatch') {
		return new StoreError('forbidden', message, name);
	}
	// Before the name: the SDK renames a refused or reset connection to `TimeoutError`.
	const transportCode = (err as { code?: unknown })?.code;
	if (typeof transportCode === 'string' && NO_ANSWER_CODES.has(transportCode)) {
		return outage('unavailable', transportCode);
	}
	if (name === 'TimeoutError' || name === 'RequestTimeout') return outage('timeout', name);
	const status = (err as { $metadata?: { httpStatusCode?: number } })?.$metadata?.httpStatusCode ?? 0;
	if (name === 'SlowDown' || name === 'ServiceUnavailable' || status === 429 || status >= 500) {
		return outage('unavailable', name);
	}

	return new StoreError('unknown', message, name || undefined);
}
