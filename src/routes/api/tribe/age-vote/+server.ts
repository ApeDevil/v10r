import * as v from 'valibot';
import { castAgeVoteSchema, withdrawAgeVoteSchema } from '#lib/schemas/tribe/age.ts';
import { ServerError } from '#lib/server/errors/index.ts';
import { guardApiUser } from '#lib/server/http/guards.ts';
import { createLimiter, rateLimitResponse } from '#lib/server/http/rate-limit.ts';
import { apiError, apiNoContent, apiOk, apiValidationError } from '#lib/server/http/response.ts';
import { admitTribeReader, castAgeVote, withdrawAgeVote } from '#lib/server/tribe/age/index.ts';
import { registeredSeedTypes } from '#lib/server/tribe/index.ts';
import type { RequestHandler } from './$types';

const voterLimit = createLimiter('ratelimit:tribe:age-vote', 10, '1 m');

export const PUT: RequestHandler = async ({ request, locals }) => {
	const guard = guardApiUser(locals);
	if ('error' in guard) return guard.error;
	const voterId = guard.user.id;
	const allowance = await voterLimit.limit(voterId);
	if (!allowance.success) return rateLimitResponse(allowance.reset);

	const parsed = v.safeParse(castAgeVoteSchema, await request.json().catch(() => null));
	if (!parsed.success) return apiValidationError(parsed.issues);
	const { seed, ageLevel } = parsed.output;

	try {
		const { authorAgeLevel } = await registeredSeedTypes.admit(seed, 'age', locals.locale);
		await admitTribeReader({ seed, authorAgeLevel, viewerId: voterId });
		return apiOk(await castAgeVote({ seed, ageLevel, voterId }));
	} catch (error) {
		if (error instanceof ServerError) return apiError(error.toStatus(), error.kind, error.message);
		throw error;
	}
};

export const DELETE: RequestHandler = async ({ request, locals }) => {
	const guard = guardApiUser(locals);
	if ('error' in guard) return guard.error;
	const allowance = await voterLimit.limit(guard.user.id);
	if (!allowance.success) return rateLimitResponse(allowance.reset);

	const parsed = v.safeParse(withdrawAgeVoteSchema, await request.json().catch(() => null));
	if (!parsed.success) return apiValidationError(parsed.issues);

	await withdrawAgeVote({ seed: parsed.output.seed, voterId: guard.user.id });
	return apiNoContent();
};
