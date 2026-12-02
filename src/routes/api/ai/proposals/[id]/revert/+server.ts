/**
 * POST /api/ai/proposals/[id]/revert — undo a plan that ran.
 *
 * An adapter: auth and rate limit; ownership, healing and the idempotent answers are the
 * lifecycle's (`revertProposalRequest`). The undo itself is compensation, step by step, each a compare-and-swap against
 * what the plan left behind — see `ai/proposals/revert-proposal.ts`.
 *
 * Idempotency: one revert per proposal. The claim is a conditional UPDATE from a null
 * `revert_status`, so a double-tap finds the revert already claimed and answers from its
 * receipts. A revert still `reverting` long after its last heartbeat is healed to
 * `revert_failed` first; its receipts say which steps were undone.
 */

import { revertProposalRequest } from '#lib/server/ai/proposals/lifecycle.ts';
import { classifyDbError, safeDbMessage } from '#lib/server/db/errors.ts';
import { guardApiUser } from '#lib/server/http/guards.ts';
import { proposalAnswerResponse } from '#lib/server/http/proposal-answer.ts';
import { createLimiter, rateLimitResponse } from '#lib/server/http/rate-limit.ts';
import { apiError } from '#lib/server/http/response.ts';
import type { RequestHandler } from './$types';

// The undo runs inside this request, like the plan did; the same ceiling the approve route
// declares, which the shared heartbeat lease (`EXECUTION_LEASE_MS`) is sized against.
export const config = { runtime: 'nodejs22.x', maxDuration: 60 };

// An undo runs desk mutations; cap per-user throughput like the approve door does.
const revertLimiter = createLimiter('rl:ai:proposal:revert', 20, '1 m');

export const POST: RequestHandler = async ({ params, locals }) => {
	const guard = guardApiUser(locals);
	if ('error' in guard) return guard.error;
	const { user } = guard;

	const { success, reset } = await revertLimiter.limit(user.id);
	if (!success) return rateLimitResponse(reset);

	try {
		return proposalAnswerResponse(await revertProposalRequest(params.id, user.id), 'revert');
	} catch (err) {
		const dbErr = classifyDbError(err);
		return apiError(dbErr.toStatus(), dbErr.kind, safeDbMessage(dbErr.kind));
	}
};
