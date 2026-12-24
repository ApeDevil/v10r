import * as v from 'valibot';
import { getLatestRevision, getPostById, PostNotPublishableError, publishRevision } from '#lib/server/blog/index.ts';
import { PublishSchema } from '#lib/server/blog/schemas.ts';
import { guardApiBlogAuthor, guardPostOwnership } from '#lib/server/http/guards.ts';
import { createLimiter, rateLimitResponse } from '#lib/server/http/rate-limit.ts';
import { apiError, apiOk, apiValidationError } from '#lib/server/http/response.ts';
import type { RequestHandler } from './$types';

const limiter = createLimiter('rl:blog:publish', 10, '1 m');

/** Publish the latest revision for a post. */
export const POST: RequestHandler = async ({ params, request, locals }) => {
	const guard = guardApiBlogAuthor(locals);
	if ('error' in guard) return guard.error;
	const { user } = guard;

	const { success, reset } = await limiter.limit(user.id);
	if (!success) return rateLimitResponse(reset);

	const owned = guardPostOwnership(await getPostById(params.id), user);
	if ('error' in owned) return owned.error;

	const parsed = v.safeParse(PublishSchema, await request.json().catch(() => ({})));
	if (!parsed.success) return apiValidationError(parsed.issues);
	const { locale } = parsed.output;

	const rev = await getLatestRevision(params.id, locale);
	if (!rev) return apiError(400, 'no_revisions', 'Post has no revisions to publish');

	try {
		await publishRevision(params.id, locale, rev.id);
	} catch (err) {
		if (err instanceof PostNotPublishableError) return apiError(409, 'not_publishable', err.message);
		throw err;
	}

	return apiOk({ revisionId: rev.id });
};
