import { ServerError } from '#lib/server/errors/index.ts';

/**
 * The failures the pipeline raises: the embedding provider, the AI budget refusing the call, an
 * ingest that cannot proceed, and
 * an ingest overtaken by its own retirement (`withdrawn`: the source was withdrawn or the
 * document retired mid-flight, so the copy was retired instead of published).
 */
export type RetrievalErrorKind = 'embedding' | 'budget' | 'ingestion' | 'withdrawn';

export class RetrievalError extends ServerError {
	constructor(
		public readonly kind: RetrievalErrorKind,
		message: string,
		options?: { cause?: unknown },
	) {
		super(kind, message);
		this.name = 'RetrievalError';
		if (options?.cause !== undefined) {
			(this as { cause?: unknown }).cause = options.cause;
		}
	}

	override toStatus(): number {
		return retrievalErrorToStatus(this.kind);
	}
}

/** Map RetrievalErrorKind to HTTP status code */
export function retrievalErrorToStatus(kind: RetrievalErrorKind): number {
	switch (kind) {
		case 'embedding':
			return 502;
		case 'budget':
			return 429;
		case 'ingestion':
			return 422;
		case 'withdrawn':
			return 409;
	}
}
