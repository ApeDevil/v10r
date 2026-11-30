/**
 * The HTTP translation of the proposal lifecycle's answers (`ai/proposals/lifecycle.ts`): one
 * table per door, so a refusal reads the same wherever it is raised and no route decides a
 * transition. Codes are the client contract (`proposal_<status>`, `proposal_expired`, …).
 */
import type { ProposalAnswer } from '#lib/server/ai/proposals/lifecycle.ts';
import type { ProposalOutcome } from '#lib/types/ai-proposal.ts';
import { apiError, apiOk } from './response';

export type ProposalDoor = 'approve' | 'reject' | 'revert' | 'read';

const IN_FLIGHT: Record<ProposalDoor, [string, string]> = {
	approve: ['proposal_in_flight', 'Proposal is already executing. Poll /api/ai/proposals/[id] for status.'],
	reject: ['proposal_in_flight', 'Proposal is already executing.'],
	revert: ['revert_in_flight', 'The undo is already running. Poll /api/ai/proposals/[id] for status.'],
	read: ['proposal_in_flight', 'Proposal is already executing.'],
};

const TERMINAL: Record<ProposalDoor, (status: string) => string> = {
	approve: (status) => `Proposal is ${status} and cannot be executed.`,
	reject: (status) => `Proposal is ${status} — cannot reject.`,
	revert: (status) => `Proposal is ${status} — nothing ran to undo.`,
	read: (status) => `Proposal is ${status}.`,
};

/** The response for a lifecycle answer; `body` shapes a successful outcome for the door. */
export function proposalAnswerResponse(
	answer: ProposalAnswer,
	door: ProposalDoor,
	body: (outcome: ProposalOutcome) => unknown = (outcome) => outcome,
): Response {
	if (answer.kind === 'outcome') return apiOk(body(answer.outcome));
	if (answer.kind === 'in_flight') return apiError(409, ...IN_FLIGHT[door]);
	switch (answer.reason) {
		case 'not_found':
			return apiError(404, 'not_found', 'Proposal not found.');
		case 'expired':
			return apiError(409, 'proposal_expired', 'This proposal expired before it ran. Ask again to get a fresh one.');
		case 'state_changed':
			return apiError(409, 'proposal_state_changed', 'Proposal state changed — reload.');
		case 'terminal':
			return apiError(409, `proposal_${answer.status}`, TERMINAL[door](answer.status));
		case 'quoted_content_unauthorized':
			return apiError(
				409,
				'quoted_content_unauthorized',
				'This call would send content the assistant read. Authorize that content explicitly to run it.',
			);
		case 'revert_unavailable':
			return apiError(409, 'revert_unavailable', 'This plan ran before undo was recorded, so it cannot be undone.');
	}
}
