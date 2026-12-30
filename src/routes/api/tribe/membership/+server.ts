import { tribeMembershipSchema } from '#lib/schemas/tribe/discussion.ts';
import { guardApiUser } from '#lib/server/http/guards.ts';
import { apiNoContent } from '#lib/server/http/response.ts';
import { joinOpenTribe, leaveTribe } from '#lib/server/tribe/discussion/index.ts';
import { answerBody, overChangeLimit } from '../tribe-request.ts';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request, locals }) => {
	const guard = guardApiUser(locals);
	if ('error' in guard) return guard.error;

	return (
		(await overChangeLimit(guard.user.id)) ??
		answerBody(tribeMembershipSchema, request, async ({ seed }) => {
			await joinOpenTribe(seed, guard.user.id, locals.locale);
			return apiNoContent();
		})
	);
};

export const DELETE: RequestHandler = async ({ request, locals }) => {
	const guard = guardApiUser(locals);
	if ('error' in guard) return guard.error;

	return (
		(await overChangeLimit(guard.user.id)) ??
		answerBody(tribeMembershipSchema, request, async ({ seed }) => {
			await leaveTribe(seed, guard.user.id);
			return apiNoContent();
		})
	);
};
