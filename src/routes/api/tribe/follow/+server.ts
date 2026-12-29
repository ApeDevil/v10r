import * as v from 'valibot';
import { followTribeSchema } from '#lib/schemas/tribe/follow.ts';
import { guardApiUser } from '#lib/server/http/guards.ts';
import { createLimiter, rateLimitResponse } from '#lib/server/http/rate-limit.ts';
import { apiError, apiOk, apiValidationError } from '#lib/server/http/response.ts';
import { setTribeFollow } from '#lib/server/tribe/follow/index.ts';
import { SeedRefusedError } from '#lib/server/tribe/index.ts';
import type { RequestHandler } from './$types';

const userLimit = createLimiter('ratelimit:tribe:follow:user', 20, '1 m');

export const PUT: RequestHandler = async ({ request, locals }) => {
	const guard = guardApiUser(locals);
	if ('error' in guard) return guard.error;

	const { success, reset } = await userLimit.limit(guard.user.id);
	if (!success) return rateLimitResponse(reset);

	const parsed = v.safeParse(followTribeSchema, await request.json().catch(() => null));
	if (!parsed.success) return apiValidationError(parsed.issues);

	try {
		return apiOk(await setTribeFollow(parsed.output, { userId: guard.user.id, locale: locals.locale }));
	} catch (err) {
		if (err instanceof SeedRefusedError) return apiError(err.toStatus(), err.refusal, err.message);
		throw err;
	}
};
