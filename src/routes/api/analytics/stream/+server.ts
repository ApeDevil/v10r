import { ipLimitKey } from '#lib/server/abuse/index.ts';
import { createLimiter, rateLimitResponse } from '#lib/server/http/rate-limit.ts';
import { openLiveDemoStream } from '#lib/server/showcases/live-analytics/stream.ts';
import type { RequestHandler } from './$types';

const connectLimiter = createLimiter('rl:analytics:stream', 10, '1 m');

export const config = { runtime: 'nodejs22.x', maxDuration: 60 };

export const GET: RequestHandler = async ({ locals, getClientAddress }) => {
	const { success, reset } = await connectLimiter.limit(ipLimitKey(locals.clientIp ?? getClientAddress()));
	if (!success) return rateLimitResponse(reset);
	return openLiveDemoStream();
};
