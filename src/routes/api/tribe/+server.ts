import { tribeSeedSchema } from '#lib/schemas/tribe/seed.ts';
import { apiOk } from '#lib/server/http/response.ts';
import { deferAfterResponse } from '#lib/server/platform/index.ts';
import { readTribeOpening } from '#lib/server/tribe/discussion/index.ts';
import { recordTribeVisit } from '#lib/server/tribe/follow/index.ts';
import type { RequestHandler } from './$types';
import { answerInput, overReadLimit, seedInQuery } from './tribe-request.ts';

export const GET: RequestHandler = async ({ url, locals }) =>
	(await overReadLimit(locals)) ??
	answerInput(tribeSeedSchema, seedInQuery(url.searchParams), async (seed) => {
		const viewerId = locals.user?.id ?? null;
		const opening = await readTribeOpening(seed, { viewerId, locale: locals.locale });
		if (viewerId && opening.summary) deferAfterResponse('tribe:visit', () => recordTribeVisit(seed, viewerId));
		return apiOk(opening);
	});
