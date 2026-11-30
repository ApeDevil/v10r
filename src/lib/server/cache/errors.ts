import { ServerError } from '#lib/server/errors/index.ts';

export type CacheErrorKind = 'credentials' | 'command' | 'timeout' | 'limit' | 'unavailable' | 'unknown';

export class CacheError extends ServerError {
	constructor(
		public readonly kind: CacheErrorKind,
		message: string,
		public readonly code?: string,
	) {
		super(kind, message, code);
		this.name = 'CacheError';
	}

	override toStatus(): number {
		switch (this.kind) {
			case 'credentials':
				return 502;
			case 'command':
				return 400;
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

/** Classify an Upstash Redis error into a CacheErrorKind. */
export function classifyCacheError(err: unknown): CacheError {
	if (err instanceof CacheError) return err;

	const message = err instanceof Error ? err.message : 'Unknown cache error';
	const name = (err as { name?: string })?.name ?? '';
	// The provider's message decides the kind and is never kept: it is external text.
	const SAFE = 'The cache service failed.';

	if (message.includes('Unauthorized') || message.includes('401') || name === 'UrlError') {
		return new CacheError('credentials', SAFE, '401');
	}
	if (message.includes('WRONGTYPE')) {
		return new CacheError('command', SAFE, 'WRONGTYPE');
	}
	if (message.includes('timeout') || message.includes('ETIMEDOUT') || name === 'TimeoutError') {
		return new CacheError('timeout', SAFE, 'TIMEOUT');
	}
	if (message.includes('rate') || message.includes('429')) {
		return new CacheError('limit', SAFE, '429');
	}
	if (name === 'TypeError' || message.includes('fetch failed')) {
		return new CacheError('unavailable', SAFE, 'NETWORK');
	}

	return new CacheError('unknown', SAFE);
}
