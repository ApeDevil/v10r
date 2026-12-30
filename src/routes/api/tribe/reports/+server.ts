import * as v from 'valibot';
import { fileTribeReportSchema } from '#lib/schemas/tribe/reporting.ts';
import { getAdminUserIds } from '#lib/server/auth/admin-ids.ts';
import { payloadTooLargeResponse, readJsonBounded } from '#lib/server/http/body.ts';
import { guardApiUser } from '#lib/server/http/guards.ts';
import { createLimiter, rateLimitResponse } from '#lib/server/http/rate-limit.ts';
import { apiError, apiOk, apiValidationError } from '#lib/server/http/response.ts';
import { registeredSeedTypes, SeedRefusedError } from '#lib/server/tribe/index.ts';
import {
	alertAdministrators,
	fileReport,
	ReportingRefusedError,
	tellAuthor,
} from '#lib/server/tribe/reporting/index.ts';
import type { RequestHandler } from './$types';

const MAX_BODY_BYTES = 8 * 1024;
const reportLimiter = createLimiter('ratelimit:tribe:report', 10, '1 h');
const alertLimiter = createLimiter('ratelimit:tribe:child-safety-alert', 10, '1 h');

export const POST: RequestHandler = async ({ request, locals }) => {
	const guard = guardApiUser(locals);
	if ('error' in guard) return guard.error;
	const { user } = guard;

	const { success, reset } = await reportLimiter.limit(user.id);
	if (!success) return rateLimitResponse(reset);

	const body = await readJsonBounded(request, MAX_BODY_BYTES);
	if (!body.ok) {
		if (body.reason === 'too_large') return payloadTooLargeResponse(MAX_BODY_BYTES);
		return apiError(400, 'invalid_body', 'Request body must be valid JSON.');
	}
	const parsed = v.safeParse(fileTribeReportSchema, body.value);
	if (!parsed.success) return apiValidationError(parsed.issues);
	const { seed } = parsed.output;

	try {
		const { authorId: seedAuthorId } = await registeredSeedTypes.admit(seed, 'reporting', locals.locale);
		const filed = await fileReport(parsed.output, { reporterId: user.id, seedAuthorId });
		if (filed.isNewChildSafetyCase && (await alertLimiter.limit('all')).success) {
			await alertAdministrators(getAdminUserIds());
		}
		if (filed.hiddenAuthorId) await tellAuthor(filed.hiddenAuthorId, 'hidden', seed, locals.locale);
		return apiOk({ alreadyReported: filed.alreadyReported });
	} catch (err) {
		if (err instanceof SeedRefusedError || err instanceof ReportingRefusedError) {
			return apiError(err.toStatus(), err.kind, err.message);
		}
		throw err;
	}
};
