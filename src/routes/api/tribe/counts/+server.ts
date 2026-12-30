import { tribeCountsQuerySchema } from '#lib/schemas/tribe/discussion.ts';
import { apiOk } from '#lib/server/http/response.ts';
import { countTribes } from '#lib/server/tribe/discussion/index.ts';
import { answerInput, overReadLimit } from '../tribe-request.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ url, locals, setHeaders }) => {
	const asked = { seedType: url.searchParams.get('type'), seedIds: url.searchParams.getAll('id') };
	return (
		(await overReadLimit(locals)) ??
		answerInput(tribeCountsQuerySchema, asked, async ({ seedType, seedIds }) => {
			const counts = await countTribes(seedType, seedIds);
			setHeaders({ 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300' });
			return apiOk(counts);
		})
	);
};
