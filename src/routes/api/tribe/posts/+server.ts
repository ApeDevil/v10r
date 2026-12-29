import { createTribePostSchema, listTribePostsQuerySchema } from '#lib/schemas/tribe/discussion.ts';
import { guardApiUser } from '#lib/server/http/guards.ts';
import { apiOk } from '#lib/server/http/response.ts';
import { createTribePost, listTribePosts } from '#lib/server/tribe/discussion/index.ts';
import { answerBody, answerInput, overPostLimit, overReadLimit, seedInQuery } from '../tribe-request.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ url, locals }) => {
	const asked = { seed: seedInQuery(url.searchParams), cursor: url.searchParams.get('cursor') ?? undefined };
	return (
		(await overReadLimit(locals)) ??
		answerInput(listTribePostsQuerySchema, asked, async (query) =>
			apiOk(await listTribePosts(query, { viewerId: locals.user?.id ?? null, locale: locals.locale })),
		)
	);
};

export const POST: RequestHandler = async ({ request, locals }) => {
	const guard = guardApiUser(locals);
	if ('error' in guard) return guard.error;

	return (
		(await overPostLimit(guard.user.id)) ??
		answerBody(createTribePostSchema, request, async (input) => {
			const { post, isRepeat } = await createTribePost(input, guard.user, locals.locale);
			return apiOk(post, isRepeat ? 200 : 201);
		})
	);
};
