/**
 * POST /api/ai/proposals/[id]/approve — approve and run a proposal.
 * DELETE on the same URL denies a still-pending proposal.
 *
 * An adapter: the session, the rate limit and the body; every lifecycle decision (ownership,
 * expiry, the execution claim, idempotency, the external branch) is
 * `ai/proposals/lifecycle.ts`, and every refusal reads through `http/proposal-answer.ts`.
 * The body may carry `{ "authorizeQuotedContent": true }` — required when an external disclosure
 * quotes content the turn read.
 */

import { approveProposalRequest, rejectProposalRequest } from '#lib/server/ai/proposals/lifecycle.ts';
import { classifyDbError, safeDbMessage } from '#lib/server/db/errors.ts';
import { readJsonBounded } from '#lib/server/http/body.ts';
import { actorRole, guardApiUser } from '#lib/server/http/guards.ts';
import { proposalAnswerResponse } from '#lib/server/http/proposal-answer.ts';
import { createLimiter, rateLimitResponse } from '#lib/server/http/rate-limit.ts';
import { apiError } from '#lib/server/http/response.ts';
import type { RequestHandler } from './$types';

// The run's ceiling, declared here rather than inherited from the project's default: a
// plan is executed inside this request, step by step, and `EXECUTION_LEASE_MS` reasons
// about the gap between two heartbeats — never about a run that outlives the function.
export const config = { runtime: 'nodejs22.x', maxDuration: 60 };

// Proposal execution runs desk mutations; cap per-user throughput. Idempotency
// caps repeat-execution of one proposal, but not a flood of distinct proposals.
const executeLimiter = createLimiter('rl:ai:proposal:execute', 20, '1 m');

/** The approve body: optional, one flag. Anything else in it is ignored. */
async function authorizeQuotedContentOf(request: Request): Promise<boolean> {
	const body = await readJsonBounded<{ authorizeQuotedContent?: unknown }>(request, 1024);
	return body.ok && body.value !== null && typeof body.value === 'object' && body.value.authorizeQuotedContent === true;
}

export const POST: RequestHandler = async ({ params, locals, request }) => {
	const guard = guardApiUser(locals);
	if ('error' in guard) return guard.error;
	const { user } = guard;

	const { success, reset } = await executeLimiter.limit(user.id);
	if (!success) return rateLimitResponse(reset);

	try {
		const answer = await approveProposalRequest(
			params.id,
			{ userId: user.id, role: actorRole(locals) ?? 'user' },
			{ authorizeQuotedContent: await authorizeQuotedContentOf(request), signal: request.signal },
		);
		return proposalAnswerResponse(answer, 'approve');
	} catch (err) {
		const dbErr = classifyDbError(err);
		return apiError(dbErr.toStatus(), dbErr.kind, safeDbMessage(dbErr.kind));
	}
};

/** DELETE /api/ai/proposals/[id]/approve — deny a pending proposal. */
export const DELETE: RequestHandler = async ({ params, locals }) => {
	const guard = guardApiUser(locals);
	if ('error' in guard) return guard.error;
	const { user } = guard;

	try {
		const answer = await rejectProposalRequest(params.id, user.id);
		return proposalAnswerResponse(answer, 'reject', (outcome) => ({ id: outcome.id, status: outcome.status }));
	} catch (err) {
		const dbErr = classifyDbError(err);
		return apiError(dbErr.toStatus(), dbErr.kind, safeDbMessage(dbErr.kind));
	}
};
