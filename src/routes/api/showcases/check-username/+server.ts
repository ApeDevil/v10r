import { ipLimitKey } from '#lib/server/abuse/index.ts';
import { getClientIp } from '#lib/server/http/client-ip.ts';
import { createLimiter, rateLimitResponse } from '#lib/server/http/rate-limit.ts';
import { apiOk } from '#lib/server/http/response.ts';
import { USERNAME_CHECK_RATE_LIMIT_MAX, USERNAME_CHECK_RATE_LIMIT_WINDOW } from '#lib/server/showcases/config.ts';
import { isUsernameAvailable } from '#lib/server/showcases/username-availability.ts';
import type { RequestHandler } from './$types';

const limiter = createLimiter('rl:username:check', USERNAME_CHECK_RATE_LIMIT_MAX, USERNAME_CHECK_RATE_LIMIT_WINDOW);

export const GET: RequestHandler = async (event) => {
	const { success, reset } = await limiter.limit(ipLimitKey(getClientIp(event)));
	if (!success) return rateLimitResponse(reset);

	const username = event.url.searchParams.get('u') ?? '';

	// Simulated network delay (showcase demo only). Kept after the rate-limit so
	// it can't be used for cost amplification on Vercel function-time billing.
	await new Promise((r) => setTimeout(r, 300));

	return apiOk({ available: isUsernameAvailable(username) });
};
