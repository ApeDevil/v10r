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

const UNREACHED = /^E(CONNRE(SET|FUSED)|PIPE|(HOST|NET)UNREACH|NOTFOUND|AI_AGAIN)$/;
const OUTAGE_MESSAGE = 'Object storage did not answer.';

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
	const { code: transport = '', $metadata } = Object(err);
	// The SDK renames a refused or reset connection to `TimeoutError`.
	if (
		UNREACHED.test(transport) ||
		name === 'SlowDown' ||
		name === 'ServiceUnavailable' ||
		$metadata?.httpStatusCode === 429 ||
		$metadata?.httpStatusCode >= 500
	) {
		return new StoreError('unavailable', OUTAGE_MESSAGE, transport || name);
	}
	if (name === 'TimeoutError' || name === 'RequestTimeout') {
		return new StoreError('timeout', OUTAGE_MESSAGE, name);
	}

	return new StoreError('unknown', message, name || undefined);
}
