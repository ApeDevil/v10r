import { describeFailure } from '#lib/server/errors/index.ts';
import { Neo4jError, safeGraphMessage } from '#lib/server/graph/errors.ts';
import { READ_RATE_LIMIT_MAX, READ_RATE_LIMIT_WINDOW } from '#lib/server/http/config.ts';
import { guardApiUser } from '#lib/server/http/guards.ts';
import { createLimiter, rateLimitResponse } from '#lib/server/http/rate-limit.ts';
import { apiError, apiOk } from '#lib/server/http/response.ts';
import { SYSTEM_DOCS_USER_ID } from '#lib/server/retrieval/config.ts';
import { readEntityPath } from '#lib/server/retrieval/graph-views.ts';
import type { RequestHandler } from './$types';

const limiter = createLimiter('rl:retrieval:graph:path', READ_RATE_LIMIT_MAX, READ_RATE_LIMIT_WINDOW);

// Owner-scoped (Wave 2.1): path endpoints must be owned by the caller at every hop.
export const GET: RequestHandler = async ({ url, locals }) => {
	const guard = guardApiUser(locals);
	if ('error' in guard) return guard.error;
	const { user } = guard;

	const { success, reset } = await limiter.limit(user.id);
	if (!success) return rateLimitResponse(reset);

	const fromId = url.searchParams.get('from');
	const toId = url.searchParams.get('to');
	const maxHopsParam = url.searchParams.get('maxHops');

	if (!fromId || !toId) {
		return apiError(400, 'missing_params', 'Both "from" and "to" element IDs are required.');
	}
	if (fromId === toId) {
		return apiError(400, 'same_node', 'Start and end must be different entities.');
	}

	const maxHops = maxHopsParam ? Math.min(Math.max(parseInt(maxHopsParam, 10) || 4, 1), 6) : 4;

	try {
		const path = await readEntityPath(fromId, toId, [user.id, SYSTEM_DOCS_USER_ID], maxHops);
		if (!path) {
			return apiError(404, 'path_not_found', `No path found within ${maxHops} hops.`);
		}
		return apiOk(path);
	} catch (err) {
		if (err instanceof Neo4jError) {
			// Launder the driver message: it can echo Cypher fragments (label and
			// property names). Mirrors safeDbMessage() on the Postgres path.
			return apiError(err.toStatus(), 'graph_error', safeGraphMessage(err.kind));
		}
		console.error(`[api:retrieval:graph:path] failed ${describeFailure(err)}`);
		return apiError(500, 'path_failed', 'Failed to find path.');
	}
};
