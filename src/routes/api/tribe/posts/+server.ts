import { createTribePostSchema, listTribePostsQuerySchema } from '#lib/schemas/tribe/discussion.ts';
import { guardApiUser } from '#lib/server/http/guards.ts';
import { apiOk } from '#lib/server/http/response.ts';
import { deferAfterResponse } from '#lib/server/platform/index.ts';
import { createTribePost, listTribePosts } from '#lib/server/tribe/discussion/index.ts';
import { announceTribePost } from '#lib/server/tribe/follow/index.ts';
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
	const author = guard.user;

	return (
		(await overPostLimit(author.id)) ??
		answerBody(createTribePostSchema, request, async (input) => {
			const { post, isRepeat } = await createTribePost(input, author, locals.locale);
			if (!isRepeat) deferAfterResponse('tribe:announce-post', () => announceTribePost(input.seed, author.id));
			return apiOk(post, isRepeat ? 200 : 201);
		})
	);
};
