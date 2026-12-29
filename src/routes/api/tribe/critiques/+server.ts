import * as v from 'valibot';
import { listCritiquesQuerySchema } from '#lib/schemas/tribe/rating.ts';
import { ipLimitKey } from '#lib/server/abuse/index.ts';
import { ServerError } from '#lib/server/errors/index.ts';
import { createLocalLimiter, rateLimitResponse } from '#lib/server/http/rate-limit.ts';
import { apiError, apiOk, apiValidationError } from '#lib/server/http/response.ts';
import { admitTribeReader } from '#lib/server/tribe/age/index.ts';
import { registeredSeedTypes } from '#lib/server/tribe/index.ts';
import { listCritiques } from '#lib/server/tribe/rating/index.ts';
import type { RequestHandler } from './$types';

const perAddress = createLocalLimiter(60, '1 m');

export const GET: RequestHandler = async ({ url, locals }) => {
	const admitted = await perAddress.limit(ipLimitKey(locals.clientIp));
	if (!admitted.success) return rateLimitResponse(admitted.reset);

	const parsed = v.safeParse(listCritiquesQuerySchema, {
		seed: { type: url.searchParams.get('seedType'), id: url.searchParams.get('seedId') },
		cursor: url.searchParams.get('cursor') ?? undefined,
	});
	if (!parsed.success) return apiValidationError(parsed.issues);

	try {
		const { seed } = parsed.output;
		const { authorAgeLevel } = await registeredSeedTypes.admit(seed, 'rating', locals.locale);
		await admitTribeReader({ seed, authorAgeLevel, viewerId: locals.user?.id ?? null });
		return apiOk(await listCritiques({ ...parsed.output, viewerId: locals.user?.id }));
	} catch (error) {
		if (error instanceof ServerError) return apiError(error.toStatus(), error.kind, error.message);
		throw error;
	}
};
