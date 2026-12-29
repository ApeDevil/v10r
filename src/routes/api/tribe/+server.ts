import { tribeSeedSchema } from '#lib/schemas/tribe/seed.ts';
import { apiOk } from '#lib/server/http/response.ts';
import { readTribeOpening } from '#lib/server/tribe/discussion/index.ts';
import type { RequestHandler } from './$types';
import { answerInput, overReadLimit, seedInQuery } from './tribe-request.ts';

export const GET: RequestHandler = async ({ url, locals }) =>
	(await overReadLimit(locals)) ??
	answerInput(tribeSeedSchema, seedInQuery(url.searchParams), async (seed) =>
		apiOk(await readTribeOpening(seed, { viewerId: locals.user?.id ?? null, locale: locals.locale })),
	);
