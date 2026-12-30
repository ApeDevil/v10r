import * as v from 'valibot';
import { editTribePostSchema } from '#lib/schemas/tribe/discussion.ts';
import { guardApiUser } from '#lib/server/http/guards.ts';
import { apiNoContent, apiOk } from '#lib/server/http/response.ts';
import { deleteOwnTribePost, editOwnTribePost } from '#lib/server/tribe/discussion/index.ts';
import { answerBody, answerInput, overChangeLimit } from '../../tribe-request.ts';
import type { RequestHandler } from './$types';

export const PATCH: RequestHandler = async ({ request, params, locals }) => {
	const guard = guardApiUser(locals);
	if ('error' in guard) return guard.error;

	return (
		(await overChangeLimit(guard.user.id)) ??
		answerBody(editTribePostSchema, request, async ({ body }) =>
			apiOk(await editOwnTribePost(params.id, body, guard.user, locals.locale)),
		)
	);
};

export const DELETE: RequestHandler = async ({ params, locals }) => {
	const guard = guardApiUser(locals);
	if ('error' in guard) return guard.error;

	return (
		(await overChangeLimit(guard.user.id)) ??
		answerInput(v.string(), params.id, async (postId) => {
			await deleteOwnTribePost(postId, guard.user.id);
			return apiNoContent();
		})
	);
};
