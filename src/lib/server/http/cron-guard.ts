/**
 * What every cron entry point checks before it runs anything.
 *
 * Limit BEFORE the secret compare, the way `/api/mcp/admin` does. A shared secret with
 * no bucket in front of it is an unbounded guessing surface, and the compare itself
 * costs a crypto op per attempt. Generous: Vercel's scheduler is the only legitimate
 * caller and it fires a couple of times a day — this bounds guessing, it does not shape
 * real traffic.
 *
 * The bucket is process-local, never Upstash. `CRON_SECRET` is what actually guards the
 * endpoint; the bucket only slows a guesser down, and a per-instance count does that as
 * well as a shared one. Putting Redis in front made cron depend on it: when the free
 * quota ran out on 2026-12-03 every scheduled job was refused — including the flush that
 * drains the bot-hit buffer, which kept the buffer growing.
 */

import { secretsEqual } from '#lib/server/security/index.ts';
import { createLocalLimiter, rateLimitResponse } from './rate-limit';
import { apiError } from './response';

const limiter = createLocalLimiter(20, '1 m');

/**
 * Returns the response that ends the request (429 or 401), or null when the caller may
 * proceed. `secret` is the route's `env.CRON_SECRET` — passed in rather than read here so
 * the route file itself names the guard it relies on.
 */
export async function guardCronRequest(
	request: Request,
	clientKey: string,
	secret: string | undefined,
): Promise<Response | null> {
	const { success, reset } = await limiter.limit(clientKey);
	if (!success) return rateLimitResponse(reset);

	const auth = request.headers.get('authorization');
	if (!secret || !auth || !secretsEqual(auth, `Bearer ${secret}`)) {
		return apiError(401, 'unauthorized', 'Unauthorized');
	}
	return null;
}
