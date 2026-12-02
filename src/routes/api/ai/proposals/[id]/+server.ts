/**
 * GET /api/ai/proposals/[id] — the current outcome of a proposal.
 *
 * The client's recovery path: after a lost `/approve` response, a 409, a remount or a
 * reload it reads the status and the step receipts here instead of approving again.
 * Answers the same `ProposalOutcome` shape as the approve route, receipts and effects
 * included. Healing what time has settled is the lifecycle's (`readProposalRequest`).
 */

import { readProposalRequest } from '#lib/server/ai/proposals/lifecycle.ts';
import { classifyDbError, safeDbMessage } from '#lib/server/db/errors.ts';
import { guardApiUser } from '#lib/server/http/guards.ts';
import { proposalAnswerResponse } from '#lib/server/http/proposal-answer.ts';
import { apiError } from '#lib/server/http/response.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ params, locals }) => {
	const guard = guardApiUser(locals);
	if ('error' in guard) return guard.error;

	try {
		return proposalAnswerResponse(await readProposalRequest(params.id, guard.user.id), 'read');
	} catch (err) {
		const dbErr = classifyDbError(err);
		return apiError(dbErr.toStatus(), dbErr.kind, safeDbMessage(dbErr.kind));
	}
};
