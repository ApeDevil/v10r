import * as v from 'valibot';
import { decideReportSchema } from '#lib/schemas/tribe/reporting.ts';
import { getAuditContext } from '#lib/server/admin/index.ts';
import { payloadTooLargeResponse, readJsonBounded } from '#lib/server/http/body.ts';
import { guardApiAdmin } from '#lib/server/http/guards.ts';
import { createLimiter, rateLimitResponse } from '#lib/server/http/rate-limit.ts';
import { apiError, apiOk, apiValidationError } from '#lib/server/http/response.ts';
import { decideReport, ReportingRefusedError, tellAuthor } from '#lib/server/tribe/reporting/index.ts';
import type { RequestHandler } from './$types';

const MAX_BODY_BYTES = 8 * 1024;
const decisionLimiter = createLimiter('ratelimit:tribe:decide', 60, '1 m');

export const POST: RequestHandler = async ({ request, locals, getClientAddress }) => {
	const guard = guardApiAdmin(locals);
	if ('error' in guard) return guard.error;
	const { user } = guard;

	const { success, reset } = await decisionLimiter.limit(user.id);
	if (!success) return rateLimitResponse(reset);

	const body = await readJsonBounded(request, MAX_BODY_BYTES);
	if (!body.ok) {
		if (body.reason === 'too_large') return payloadTooLargeResponse(MAX_BODY_BYTES);
		return apiError(400, 'invalid_body', 'Request body must be valid JSON.');
	}
	const parsed = v.safeParse(decideReportSchema, body.value);
	if (!parsed.success) return apiValidationError(parsed.issues);

	try {
		const { decisionId, authorId, news } = await decideReport(
			parsed.output,
			getAuditContext(user, locals.clientIp ?? getClientAddress()),
		);
		if (authorId && news) await tellAuthor(authorId, news, parsed.output.seed, locals.locale);
		return apiOk({ decisionId });
	} catch (err) {
		if (err instanceof ReportingRefusedError) return apiError(err.toStatus(), err.kind, err.message);
		throw err;
	}
};
