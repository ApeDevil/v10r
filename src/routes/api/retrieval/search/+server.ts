import * as v from 'valibot';
import { safeParse } from 'valibot';
import { describeFailure } from '#lib/server/errors/index.ts';
import { MAX_AI_BODY_BYTES, payloadTooLargeResponse, readJsonBounded } from '#lib/server/http/body.ts';
import { guardApiUser } from '#lib/server/http/guards.ts';
import { createLimiter, rateLimitResponse } from '#lib/server/http/rate-limit.ts';
import { apiError, apiOk, apiValidationError } from '#lib/server/http/response.ts';
import { SEARCH_RATE_LIMIT_MAX, SEARCH_RATE_LIMIT_WINDOW } from '#lib/server/retrieval/config.ts';
import { RetrievalError, retrievalErrorToStatus } from '#lib/server/retrieval/errors.ts';
import { retrieve } from '#lib/server/retrieval/index.ts';
import type { RequestHandler } from './$types';

const ratelimit = createLimiter('rl:retrieval:search', SEARCH_RATE_LIMIT_MAX, SEARCH_RATE_LIMIT_WINDOW);

const SearchSchema = v.object({
	query: v.pipe(v.string(), v.minLength(1), v.maxLength(2000)),
	tiers: v.optional(v.array(v.picklist([1, 2, 3]))),
	maxChunks: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(20))),
	graphDepth: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(2))),
});

export const POST: RequestHandler = async ({ request, locals }) => {
	const guard = guardApiUser(locals);
	if ('error' in guard) return guard.error;
	const { user } = guard;

	const { success, reset } = await ratelimit.limit(user.id);
	if (!success) return rateLimitResponse(reset);

	const read = await readJsonBounded(request, MAX_AI_BODY_BYTES);
	if (!read.ok) {
		if (read.reason === 'too_large') return payloadTooLargeResponse(MAX_AI_BODY_BYTES);
		return apiError(400, 'invalid_body', 'Invalid request body.');
	}
	const body = read.value;

	const parsed = safeParse(SearchSchema, body);
	if (!parsed.success) {
		return apiValidationError(parsed.issues);
	}

	try {
		const result = await retrieve(parsed.output.query, {
			userId: user.id,
			budgetId: user.id,
			tiers: parsed.output.tiers ?? [1],
			maxChunks: parsed.output.maxChunks ?? 5,
			graphDepth: parsed.output.graphDepth ?? 2,
		});

		return apiOk(result);
	} catch (err) {
		console.error('[api:retrieval:search] Error:', describeFailure(err));
		if (err instanceof RetrievalError) {
			return apiError(retrievalErrorToStatus(err.kind), err.kind, err.message);
		}
		return apiError(500, 'search_failed', 'Search failed.');
	}
};
