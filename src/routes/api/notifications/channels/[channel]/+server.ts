import * as v from 'valibot';
import { guardApiUser } from '#lib/server/http/guards.ts';
import { createLimiter, rateLimitResponse } from '#lib/server/http/rate-limit.ts';
import { apiError, apiOk } from '#lib/server/http/response.ts';
import { unlinkMessagingChannel } from '#lib/server/notifications/index.ts';
import type { RequestHandler } from './$types';

const limiter = createLimiter('rl:notifications:unlink', 5, '1 h');

const messagingChannelSchema = v.picklist(['telegram', 'discord']);

/** Disconnect a chat channel. The chat is told first. */
export const DELETE: RequestHandler = async ({ params, locals }) => {
	const guard = guardApiUser(locals);
	if ('error' in guard) return guard.error;
	const { user } = guard;

	const channel = v.safeParse(messagingChannelSchema, params.channel);
	if (!channel.success) return apiError(404, 'unknown_channel', 'No such channel');

	const { success, reset } = await limiter.limit(user.id);
	if (!success) return rateLimitResponse(reset);

	return apiOk({ removed: await unlinkMessagingChannel(user.id, channel.output) });
};
