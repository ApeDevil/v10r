import * as v from 'valibot';
import { appealDecisionSchema } from '#lib/schemas/tribe/reporting.ts';
import { payloadTooLargeResponse, readJsonBounded } from '#lib/server/http/body.ts';
import { guardApiUser } from '#lib/server/http/guards.ts';
import { createLimiter, rateLimitResponse } from '#lib/server/http/rate-limit.ts';
import { apiError, apiNoContent, apiValidationError } from '#lib/server/http/response.ts';
import { appealDecision, ReportingRefusedError } from '#lib/server/tribe/reporting/index.ts';
import type { RequestHandler } from './$types';

const MAX_BODY_BYTES = 16 * 1024;
const appealLimiter = createLimiter('ratelimit:tribe:appeal', 10, '1 h');

export const POST: RequestHandler = async ({ request, locals }) => {
	const guard = guardApiUser(locals);
	if ('error' in guard) return guard.error;
	const { user } = guard;

	const { success, reset } = await appealLimiter.limit(user.id);
	if (!success) return rateLimitResponse(reset);

	const body = await readJsonBounded(request, MAX_BODY_BYTES);
	if (!body.ok) {
		if (body.reason === 'too_large') return payloadTooLargeResponse(MAX_BODY_BYTES);
		return apiError(400, 'invalid_body', 'Request body must be valid JSON.');
	}
	const parsed = v.safeParse(appealDecisionSchema, body.value);
	if (!parsed.success) return apiValidationError(parsed.issues);

	try {
		await appealDecision(parsed.output, user.id);
		return apiNoContent();
	} catch (err) {
		if (err instanceof ReportingRefusedError) return apiError(err.toStatus(), err.kind, err.message);
		throw err;
	}
};
