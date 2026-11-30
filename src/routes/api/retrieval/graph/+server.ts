import { describeFailure } from '#lib/server/errors/index.ts';
import { Neo4jError, safeGraphMessage } from '#lib/server/graph/errors.ts';
import { READ_RATE_LIMIT_MAX, READ_RATE_LIMIT_WINDOW } from '#lib/server/http/config.ts';
import { guardApiUser } from '#lib/server/http/guards.ts';
import { createLimiter, rateLimitResponse } from '#lib/server/http/rate-limit.ts';
import { apiError, apiOk } from '#lib/server/http/response.ts';
import { SYSTEM_DOCS_USER_ID } from '#lib/server/retrieval/config.ts';
import { readRetrievalGraph } from '#lib/server/retrieval/graph-views.ts';
import type { RequestHandler } from './$types';

const limiter = createLimiter('rl:retrieval:graph', READ_RATE_LIMIT_MAX, READ_RATE_LIMIT_WINDOW);

// Owner-scoped (Wave 2.1): a user sees only their own retrieval graph plus the shared
// system-docs corpus.
export const GET: RequestHandler = async ({ locals }) => {
	const guard = guardApiUser(locals);
	if ('error' in guard) return guard.error;
	const { user } = guard;

	const { success, reset } = await limiter.limit(user.id);
	if (!success) return rateLimitResponse(reset);

	try {
		const data = await readRetrievalGraph([user.id, SYSTEM_DOCS_USER_ID]);
		return apiOk(data);
	} catch (err) {
		if (err instanceof Neo4jError) {
			// Launder the driver message: it can echo Cypher fragments (label and
			// property names). Mirrors safeDbMessage() on the Postgres path.
			return apiError(err.toStatus(), 'graph_error', safeGraphMessage(err.kind));
		}
		console.error(`[api:retrieval:graph] failed ${describeFailure(err)}`);
		return apiError(500, 'graph_failed', 'Failed to load graph data.');
	}
};
