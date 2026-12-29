import * as v from 'valibot';
import { decisionNoticeQuerySchema } from '#lib/schemas/tribe/reporting.ts';
import { guardApiUser } from '#lib/server/http/guards.ts';
import { createLimiter, rateLimitResponse } from '#lib/server/http/rate-limit.ts';
import { apiError, apiOk, apiValidationError } from '#lib/server/http/response.ts';
import { readDecisionNotice } from '#lib/server/tribe/reporting/index.ts';
import type { RequestHandler } from './$types';

const noticeLimiter = createLimiter('ratelimit:tribe:decision-notice', 30, '1 m');

export const GET: RequestHandler = async ({ url, locals }) => {
	const guard = guardApiUser(locals);
	if ('error' in guard) return guard.error;
	const { user } = guard;

	const { success, reset } = await noticeLimiter.limit(user.id);
	if (!success) return rateLimitResponse(reset);

	const parsed = v.safeParse(decisionNoticeQuerySchema, Object.fromEntries(url.searchParams));
	if (!parsed.success) return apiValidationError(parsed.issues);

	const notice = await readDecisionNotice(parsed.output, user.id);
	return notice ? apiOk(notice) : apiError(404, 'decision_not_found', 'Nothing of yours is hidden here');
};
