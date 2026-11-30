/**
 * DELETE /api/account — full account erasure (GDPR Art 17).
 * Idempotent: deleting an already-deleted user returns 204, not an error.
 * Delegates to the same deleteUserData as the account page's typed-confirmation
 * form action — one definition of "delete everything".
 *
 * 503 `erasure_incomplete` when a stage stopped before the account row went; retrying resumes.
 */

import { guardApiUser } from '#lib/server/http/guards.ts';
import { createLimiter, rateLimitResponse } from '#lib/server/http/rate-limit.ts';
import { apiError, apiNoContent } from '#lib/server/http/response.ts';
import { deleteUserData, ErasureIncompleteError } from '#lib/server/privacy/index.ts';
import type { RequestHandler } from './$types';

const ratelimit = createLimiter('rl:me-delete', 3, '1m');

export const DELETE: RequestHandler = async ({ locals }) => {
	const guard = guardApiUser(locals);
	if ('error' in guard) return guard.error;
	const { user } = guard;

	const { success, reset } = await ratelimit.limit(user.id);
	if (!success) return rateLimitResponse(reset);

	try {
		await deleteUserData(user.id);
	} catch (err) {
		// The account is intact and a retry resumes. Anything else is a genuine 500.
		if (err instanceof ErasureIncompleteError) return apiError(503, err.code, err.message);
		throw err;
	}
	return apiNoContent();
};
