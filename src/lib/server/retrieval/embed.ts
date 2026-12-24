import { createGoogle } from '@ai-sdk/google';
import { embed, embedMany } from 'ai';
import {
	EMBEDDING_UNAVAILABLE_MESSAGES,
	type EmbeddingConnection,
	estimateTextTokens,
	loadEmbeddingConnection,
	reserveTokens,
	type TokenReservation,
} from '#lib/server/ai/index.ts';
import { incrEmbeddingCalls } from '#lib/server/ai/provider-usage.ts';
import { describeFailure } from '#lib/server/errors/index.ts';
import { type Deadline, startDeadline } from '#lib/server/http/deadline.ts';
import {
	DOCUMENT_EMBEDDING_ATTEMPT_MS,
	EMBEDDING_DIMENSIONS,
	EMBEDDING_MODEL,
	QUERY_EMBEDDING_BUDGET_MS,
} from './config';
import { RetrievalError } from './errors';

/**
 * Embeddings ride the administrator's Google connection. A request that already opened
 * the provider registry passes that connection in (one row read per request); anything
 * else — ingest scripts, showcases, a bare `retrieve()` — reads the row fresh, so a key
 * replaced in the admin form reaches the next embed on every instance. The model stays
 * `EMBEDDING_MODEL`: stored vectors belong to it, and a different embedding model is a
 * re-embedding operation, not a setting.
 */
async function getEmbeddingModel(supplied?: EmbeddingConnection) {
	const connection = supplied ?? (await loadEmbeddingConnection());
	if ('unavailable' in connection) {
		throw new RetrievalError('embedding', EMBEDDING_UNAVAILABLE_MESSAGES[connection.unavailable]);
	}
	return createGoogle({ apiKey: connection.apiKey }).embedding(EMBEDDING_MODEL);
}

/**
 * Whose daily AI budget pays for an embedding. Required: no embedding runs before its estimate
 * is reserved (`reserveTokens`), and it settles to the provider's reported tokens afterwards.
 */
export interface EmbeddingBudget {
	/** The account (or `ANONYMOUS_BUDGET_ID`) that pays. */
	budgetId: string;
	/** Optional work is refused, not run on this instance's own count, when Redis is unreachable. */
	optional?: boolean;
}

export interface EmbedOptions extends EmbeddingBudget {
	/** The request's already-opened Google connection; absent → read the provider row. */
	connection?: EmbeddingConnection;
}

export async function reserveEmbedding(texts: readonly string[], budget: EmbeddingBudget): Promise<TokenReservation> {
	const estimate = texts.reduce((sum, text) => sum + estimateTextTokens(text), 0);
	const admission = await reserveTokens(budget.budgetId, estimate, { optional: budget.optional });
	if (!admission.admitted) throw new RetrievalError('budget', admission.decision.reason);
	return admission.reservation;
}

function reportedTokens(result: { usage?: { tokens?: number } }): number | undefined {
	return result.usage?.tokens;
}

// Gemini embeddings are task-type-aware. Queries and documents must be embedded
// with matching RETRIEVAL_* task types or cosine similarity between a query and a
// stored chunk degrades. Single = query, batch = documents (see callers).
const queryEmbeddingOptions = {
	google: { outputDimensionality: EMBEDDING_DIMENSIONS, taskType: 'RETRIEVAL_QUERY' },
};
const documentEmbeddingOptions = {
	google: { outputDimensionality: EMBEDDING_DIMENSIONS, taskType: 'RETRIEVAL_DOCUMENT' },
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const RETRYABLE_EMBED_ERROR = /quota|rate|429|RESOURCE_EXHAUSTED/i;

/** Error class + HTTP status for a log line — never the message (it can echo the request). */
function describeEmbedError(err: unknown): string {
	if (!(err instanceof Error)) return typeof err;
	const status = (err as { statusCode?: unknown }).statusCode;
	return typeof status === 'number' ? `${err.name} ${status}` : err.name;
}

/**
 * Retries only the quota family: a single 429 would otherwise silently unground a whole chat
 * turn, while anything else (a missing key) fails fast.
 */
async function withEmbedRetry<T>(
	fn: () => Promise<T>,
	{ maxAttempts, baseDelayMs, deadline }: { maxAttempts: number; baseDelayMs: number; deadline?: Deadline },
): Promise<T> {
	let lastErr: unknown;
	for (let attempt = 0; attempt < maxAttempts; attempt++) {
		const started = performance.now();
		try {
			return await fn();
		} catch (err) {
			lastErr = err;
			const elapsed = Math.round(performance.now() - started);
			const attemptLabel = `attempt ${attempt + 1}/${maxAttempts} failed after ${elapsed}ms (${describeEmbedError(err)})`;
			const delay = baseDelayMs * 2 ** attempt;
			const outOfTime = deadline !== undefined && delay >= deadline.remainingMs();
			if (attempt === maxAttempts - 1 || outOfTime || !RETRYABLE_EMBED_ERROR.test(String(err))) {
				console.warn(`[retrieval:embed] ${attemptLabel} — giving up`);
				break;
			}
			console.warn(`[retrieval:embed] ${attemptLabel} — quota/rate error, retrying in ${delay}ms`);
			await sleep(delay);
		}
	}
	throw lastErr;
}

export async function generateEmbedding(text: string, options: EmbedOptions): Promise<number[]> {
	try {
		const model = await getEmbeddingModel(options.connection);
		const reservation = await reserveEmbedding([text], options);
		// Interactive path — tight retry budget so a grounded turn can't hang on backoff.
		// `maxRetries: 0`: the SDK would otherwise retry 429s itself (2 attempts, 2 s + 4 s
		// backoff) underneath this wrapper — invisible to the attempt log and to the turn's
		// embed timing, and up to 6 s of silent wait on the answer path. One retry layer.
		const deadline = startDeadline(QUERY_EMBEDDING_BUDGET_MS);
		const abortSignal = deadline.signal();
		const result = await withEmbedRetry(
			() => embed({ model, value: text, providerOptions: queryEmbeddingOptions, maxRetries: 0, abortSignal }),
			{ maxAttempts: 2, baseDelayMs: 1000, deadline },
		);
		// One Gemini API call against the shared Google connection's quota
		// — invisible to model_call, so count it for the quota board. Counted
		// once per SUCCESSFUL call, never per retry attempt.
		void incrEmbeddingCalls(1);
		await reservation.settle(reportedTokens(result));
		return result.embedding;
	} catch (err) {
		if (err instanceof RetrievalError) throw err;
		throw new RetrievalError('embedding', `Failed to generate embedding (${describeFailure(err)})`, { cause: err });
	}
}

export async function generateEmbeddings(texts: string[], budget: EmbeddingBudget): Promise<number[][]> {
	if (texts.length === 0) return [];

	try {
		const model = await getEmbeddingModel();
		const reservation = await reserveEmbedding(texts, budget);
		// Batch / ingest path — generous retry budget; it can afford to wait out a 429.
		// `maxRetries: 0`: one retry layer, so at most six provider calls, not six times three.
		const result = await withEmbedRetry(
			() =>
				embedMany({
					model,
					values: texts,
					providerOptions: documentEmbeddingOptions,
					maxRetries: 0,
					abortSignal: AbortSignal.timeout(DOCUMENT_EMBEDDING_ATTEMPT_MS),
				}),
			{ maxAttempts: 6, baseDelayMs: 4000 },
		);
		// One batch API call against the shared Google key (ingest path). Counted
		// as a single request — what the provider's RPD ceiling actually meters.
		void incrEmbeddingCalls(1);
		await reservation.settle(reportedTokens(result));
		return result.embeddings;
	} catch (err) {
		if (err instanceof RetrievalError) throw err;
		throw new RetrievalError('embedding', `Failed to generate embeddings (${describeFailure(err)})`, { cause: err });
	}
}
