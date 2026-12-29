import * as v from 'valibot';
import { rateSeedSchema, withdrawRatingSchema } from '#lib/schemas/tribe/rating.ts';
import { ipLimitKey } from '#lib/server/abuse/index.ts';
import { ServerError } from '#lib/server/errors/index.ts';
import { payloadTooLargeResponse, readJsonBounded } from '#lib/server/http/body.ts';
import { guardApiUser } from '#lib/server/http/guards.ts';
import { createLimiter, rateLimitResponse } from '#lib/server/http/rate-limit.ts';
import { apiError, apiNoContent, apiValidationError } from '#lib/server/http/response.ts';
import { admitTribeReader } from '#lib/server/tribe/age/index.ts';
import { registeredSeedTypes } from '#lib/server/tribe/index.ts';
import { rateSeed, withdrawRating } from '#lib/server/tribe/rating/index.ts';
import type { RequestEvent, RequestHandler } from './$types';

const MAX_RATING_BODY_BYTES = 16 * 1024;

const perPerson = createLimiter('ratelimit:tribe:rating:user', 10, '1 m');
const perAddress = createLimiter('ratelimit:tribe:rating:ip', 60, '1 h');

async function changeOwnRating<T extends v.GenericSchema>(
	{ request, locals }: RequestEvent,
	schema: T,
	change: (input: v.InferOutput<T>, userId: string) => Promise<void>,
): Promise<Response> {
	const guard = guardApiUser(locals);
	if ('error' in guard) return guard.error;
	const { user } = guard;

	const limits = await Promise.all([perPerson.limit(user.id), perAddress.limit(ipLimitKey(locals.clientIp))]);
	const exceeded = limits.find(({ success }) => !success);
	if (exceeded) return rateLimitResponse(exceeded.reset);

	const body = await readJsonBounded(request, MAX_RATING_BODY_BYTES);
	if (!body.ok) {
		return body.reason === 'too_large'
			? payloadTooLargeResponse(MAX_RATING_BODY_BYTES)
			: apiError(400, 'invalid_body', 'Request body must be valid JSON.');
	}
	const parsed = v.safeParse(schema, body.value);
	if (!parsed.success) return apiValidationError(parsed.issues);

	try {
		await change(parsed.output, user.id);
		return apiNoContent();
	} catch (error) {
		if (error instanceof ServerError) return apiError(error.toStatus(), error.kind, error.message);
		throw error;
	}
}

export const PUT: RequestHandler = (event) =>
	changeOwnRating(event, rateSeedSchema, async (rating, userId) => {
		const { seed } = rating;
		const { authorAgeLevel } = await registeredSeedTypes.admit(seed, 'rating', event.locals.locale);
		await admitTribeReader({ seed, authorAgeLevel, viewerId: userId });
		await rateSeed({ ...rating, userId });
	});

export const DELETE: RequestHandler = (event) =>
	changeOwnRating(event, withdrawRatingSchema, ({ seed }, userId) => withdrawRating({ seed, userId }));
