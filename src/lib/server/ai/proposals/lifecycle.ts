/**
 * The proposal lifecycle's one domain door (S-1). Every decision about a proposal — who may act on
 * it, what time has settled (expiry, an interrupted run), which transition is legal, and what a
 * refused request is told — is made here, for desk plans and external operations alike. The
 * routes are adapters: they read the session, call one function and translate the answer.
 *
 *   created ─► pending ─┬─► approved ─► executing ─┬─► executed (the run completed)
 *                       │   (approval)  (execution  └─► failed   (the run stopped; receipts say where)
 *                       │                claim)
 *                       ├─► rejected (denial)
 *                       └─► expired  (the consent window closed, on the database clock)
 *   executed | failed ─► revert_status: reverting ─► reverted | revert_failed  (reversion)
 *
 * The lifecycle state says how far the proposal got; it never states a remote outcome. An
 * external operation's outcome (`succeeded`, `failed`, `unknown`, `refused`) and its delivery
 * live on its own row (`agent_external_operation`), which a terminal proposal points at.
 *
 * Guarantees kept here, each held by the statement that grants it (`db/ai/proposals.ts`):
 * expiry is the proposal's alone and read on the database clock; `approved → executing` admits
 * one executor (idempotency: the proposal id is the key, a repeated approval answers from the
 * receipts); a run fenced off by its lease cannot commit another step; receipts are immutable
 * (append-only, M7); only the owner approves, denies or reverts. The database refuses incoherent
 * rows on its own (`agent_proposal_*` CHECKs, M9).
 */
import { getExternalOperation, refusePendingExternalOperation } from '#lib/server/db/ai/external-operations.ts';
import {
	approveProposal,
	getProposal,
	getProposalWithExpiry,
	hasRecoveryPoints,
	markExecuting,
	markExpiredIfPending,
	markInterruptedIfStale,
	markRevertInterruptedIfStale,
	rejectProposal,
} from '#lib/server/db/ai/proposals.ts';
import type { ApproveExternalOptions, ExternalOperationActor } from '#lib/server/external-operations/index.ts';
import type { ProposalOutcome } from '#lib/types/ai-proposal.ts';
import type { ProposalStatus } from '#lib/types/db-enums.ts';
import { executeProposal } from './execute-proposal';
import {
	type ApproveExternalProposalDeps,
	approveExternalProposal,
	recoverExternalProposal,
} from './external-approval';
import { proposalOutcome } from './proposal-outcome';
import { revertProposal } from './revert-proposal';

/** Why a lifecycle request was refused. Adapters translate; nothing else decides. */
export type ProposalRefusal =
	/** No such proposal, or not the caller's (indistinguishable on purpose). */
	| { reason: 'not_found' }
	/** The consent window closed before approval or before the execution claim. */
	| { reason: 'expired' }
	/** The proposal moved on while the request ran; reload. */
	| { reason: 'state_changed' }
	/** Already terminal: it cannot run (or be denied) now. */
	| { reason: 'terminal'; status: ProposalStatus }
	/** An external disclosure quotes read content and the request did not authorize it. */
	| { reason: 'quoted_content_unauthorized' }
	/** The plan ran before undo was recorded: reverting it would claim success and undo nothing. */
	| { reason: 'revert_unavailable' };

export type ProposalAnswer =
	| { kind: 'outcome'; outcome: ProposalOutcome }
	/** Another request holds the execution claim; the receipts so far are in the outcome. */
	| { kind: 'in_flight'; outcome?: ProposalOutcome }
	| ({ kind: 'refused' } & ProposalRefusal);

const refused = (refusal: ProposalRefusal): ProposalAnswer => ({ kind: 'refused', ...refusal });

type ProposalRow = NonNullable<Awaited<ReturnType<typeof getProposal>>>;

/** The caller's own proposal, or null. Ownership is the row's (P-7): no second read of the conversation. */
async function ownProposal(proposalId: string, userId: string): Promise<ProposalRow | null> {
	const proposal = await getProposal(proposalId);
	return proposal && proposal.userId === userId ? proposal : null;
}

/**
 * Approve and run a proposal for its owner: the external branch through the external-operations
 * executor (claim, revalidation, at most one send, receipt), the desk branch through the step
 * runner. A repeated approval answers from what is recorded; nothing runs twice.
 */
export async function approveProposalRequest(
	proposalId: string,
	actor: ExternalOperationActor,
	options: ApproveExternalOptions = {},
	deps: ApproveExternalProposalDeps = {},
): Promise<ProposalAnswer> {
	let proposal = await ownProposal(proposalId, actor.userId);
	if (!proposal) return refused({ reason: 'not_found' });

	if (await getExternalOperation(proposal.id)) {
		const answer = await approveExternalProposal(proposal.id, actor, options, deps);
		if (answer.kind !== 'refused') return answer;
		if (answer.reason === 'not_owner') return refused({ reason: 'not_found' });
		return refused({ reason: answer.reason });
	}

	// A row still `executing` long after its last heartbeat was interrupted; its receipts say
	// which steps ran.
	if (proposal.status === 'executing') proposal = (await markInterruptedIfStale(proposal.id)) ?? proposal;
	if (proposal.status === 'executed') return { kind: 'outcome', outcome: await proposalOutcome(proposal) };
	if (proposal.status === 'executing') return { kind: 'in_flight' };
	if (proposal.status === 'rejected' || proposal.status === 'expired' || proposal.status === 'failed') {
		return refused({ reason: 'terminal', status: proposal.status });
	}

	// pending → approved. The expiry bound lives in that statement's predicate, never in a check
	// of the row read above (a TOCTOU window).
	if (proposal.status === 'pending' && !(await approveProposal(proposal.id, actor.userId))) {
		return explainRefusal(proposal.id);
	}
	// approved → executing: the execution claim. One executor wins; the expiry bound holds here too.
	const claimed = await markExecuting(proposal.id);
	if (!claimed) {
		const fresh = await getProposalWithExpiry(proposal.id);
		if (fresh?.proposal.status === 'executed')
			return { kind: 'outcome', outcome: await proposalOutcome(fresh.proposal) };
		if (fresh?.proposal.status === 'approved' && fresh.isExpired) return refused({ reason: 'expired' });
		return { kind: 'in_flight' };
	}
	return { kind: 'outcome', outcome: await executeProposal(claimed, actor.userId) };
}

/**
 * Why `pending → approved` matched no row: the window closed (healed to `expired` so the next
 * read says so) or the status moved on. Diagnostic only; the refusal already held.
 */
async function explainRefusal(proposalId: string): Promise<ProposalAnswer> {
	const row = await getProposalWithExpiry(proposalId);
	if (!row) return refused({ reason: 'not_found' });
	if (row.proposal.status === 'pending' && row.isExpired) {
		await markExpiredIfPending(proposalId);
		return refused({ reason: 'expired' });
	}
	return refused({ reason: 'state_changed' });
}

/** Deny a pending proposal (the owner's "no"); its external operation, if any, can never run. */
export async function rejectProposalRequest(proposalId: string, userId: string): Promise<ProposalAnswer> {
	const proposal = await ownProposal(proposalId, userId);
	if (!proposal) return refused({ reason: 'not_found' });
	if (proposal.status !== 'pending') return refused({ reason: 'terminal', status: proposal.status });
	const rejected = await rejectProposal(proposal.id, 'user_rejected');
	if (!rejected) return refused({ reason: 'state_changed' });
	await refusePendingExternalOperation(proposal.id, 'rejected');
	return { kind: 'outcome', outcome: await proposalOutcome(rejected) };
}

/**
 * Read a proposal's current outcome for its owner, after healing what time has settled: a
 * pending row past its window is `expired`, a desk run past its lease `failed('interrupted')`,
 * a revert past its lease `revert_failed`, an external claim settled from its own row — never
 * re-run. The client's recovery path after a lost response.
 */
export async function readProposalRequest(proposalId: string, userId: string): Promise<ProposalAnswer> {
	let proposal = await ownProposal(proposalId, userId);
	if (!proposal) return refused({ reason: 'not_found' });
	if (proposal.status === 'pending') proposal = (await markExpiredIfPending(proposal.id)) ?? proposal;
	// An external operation is healed by its own row, never by the proposal's lease: its call may
	// still be inside its own lease (that one runs from the dispatch).
	const external = await recoverExternalProposal(proposal.id);
	if (external) proposal = (await getProposal(proposal.id)) ?? proposal;
	else if (proposal.status === 'executing') proposal = (await markInterruptedIfStale(proposal.id)) ?? proposal;
	if (proposal.revertStatus === 'reverting') proposal = (await markRevertInterruptedIfStale(proposal.id)) ?? proposal;
	const outcome = await proposalOutcome(proposal);
	return { kind: 'outcome', outcome: external ? { ...outcome, receiptMessage: external.receiptMessage } : outcome };
}

/**
 * Undo a plan that ran (reversion), for its owner. One revert per proposal: a repeat answers from
 * the revert's receipts, a revert past its lease is healed to `revert_failed` first.
 */
export async function revertProposalRequest(proposalId: string, userId: string): Promise<ProposalAnswer> {
	let proposal = await ownProposal(proposalId, userId);
	if (!proposal) return refused({ reason: 'not_found' });
	if (proposal.revertStatus === 'reverting') proposal = (await markRevertInterruptedIfStale(proposal.id)) ?? proposal;
	if (proposal.revertStatus === 'reverting') return { kind: 'in_flight' };
	if (proposal.revertStatus !== null) return { kind: 'outcome', outcome: await proposalOutcome(proposal) };
	if (proposal.status !== 'executed' && proposal.status !== 'failed') {
		return refused({ reason: 'terminal', status: proposal.status });
	}
	if (!(await hasRecoveryPoints(proposal.id))) return refused({ reason: 'revert_unavailable' });
	const outcome = await revertProposal(proposal, userId);
	if (outcome) return { kind: 'outcome', outcome };
	// The claim was lost to a concurrent request between the read and the UPDATE.
	const fresh = await getProposal(proposal.id);
	if (fresh?.revertStatus && fresh.revertStatus !== 'reverting') {
		return { kind: 'outcome', outcome: await proposalOutcome(fresh) };
	}
	return { kind: 'in_flight' };
}
