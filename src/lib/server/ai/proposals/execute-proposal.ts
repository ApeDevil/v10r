/**
 * Runs an approved proposal — the business half of `POST /api/ai/proposals/[id]/approve`.
 *
 * Each step's desk mutation and its receipt (`agent_proposal_step`) commit in ONE
 * transaction, so after any crash the receipts are exactly the set of mutations that
 * happened; the receipts' primary key refuses a second execution of a step. The plan is a
 * sequence, not a batch: it stops at the first step that is not `ok` and the earlier
 * steps stay — there is no rollback, and the receipts say so.
 *
 * What the user reads afterwards is deterministic: the receipt message is written here,
 * from the receipts, as an assistant row of the conversation. The desk client shows it
 * under the card and carries it in the history it sends, so the model learns what ran the
 * same way it learns everything else — no acknowledgement model call, nothing to fall
 * through into a mutating turn if the plan failed.
 */

import { saveMessages } from '#lib/server/db/ai/mutations.ts';
import {
	getProposal,
	listProposalSteps,
	lockExecuting,
	markExecuted,
	markFailed,
	recordProposalStep,
	touchExecuting,
} from '#lib/server/db/ai/proposals.ts';
import { db } from '#lib/server/db/index.ts';
import type { agentProposal, ProposedTarget } from '#lib/server/db/schema/ai/proposal.ts';
import type { StepRecoveryPoint } from '#lib/server/db/schema/ai/proposal-step.ts';
import { describeFailure } from '#lib/server/errors/index.ts';
import type { ProposalOutcome, ProposalReceiptMessage, ProposalStepReceipt } from '#lib/types/ai-proposal.ts';
import type { ProposalStatus } from '#lib/types/db-enums.ts';
import type { DeskToolScope } from '../tools/_types';
import { executeDeskToolCall } from '../tools/desk-execute';
import { effectsOfReceipts, toStepReceipt } from './proposal-outcome';
import { seedFileStates } from './revert-proposal';

type ProposalRow = typeof agentProposal.$inferSelect;

/**
 * The terminal reason the client tells apart from a step's own error text. Its sibling,
 * `'interrupted'`, is written by `markInterruptedIfStale` when a run outlives its lease.
 */
const FAILURE_CONFLICT = 'conflict';

/** Same reason the healer writes: this run lost its lease, and the fence stopped its next step. */
const FAILURE_FENCED = 'interrupted';

/**
 * The deterministic account of a run: one line per planned step — done, failed, or never
 * reached. Plain prose, because it is stored as an assistant message and read by both the
 * user and the model.
 */
export function receiptText(
	proposal: ProposalRow,
	steps: readonly ProposalStepReceipt[],
	status: ProposalStatus,
): string {
	const byIndex = new Map(steps.map((s) => [s.stepIndex, s]));
	const done = steps.filter((s) => s.kind === 'ok').length;
	const total = proposal.payload.length;
	const head =
		status === 'executed'
			? `Ran the approved plan (${done} of ${total} step${total === 1 ? '' : 's'}).`
			: `The approved plan stopped after ${done} of ${total} step${total === 1 ? '' : 's'}; nothing was rolled back.`;
	const lines = proposal.payload.map((step, index) => {
		const receipt = byIndex.get(index);
		const label = `${index + 1}. ${step.action}`;
		if (!receipt) return `${label} — not run`;
		if (receipt.kind === 'ok') {
			const version =
				receipt.output && typeof receipt.output.version === 'number' ? ` (now version ${receipt.output.version})` : '';
			return `${label} — done${version}`;
		}
		return `${label} — ${receipt.kind === 'conflict' ? 'conflict: ' : 'failed: '}${receipt.errorMessage ?? 'unknown error'}`;
	});
	return [head, ...lines].join('\n');
}

function failureOf(receipt: ProposalStepReceipt): string {
	return receipt.kind === 'conflict' ? FAILURE_CONFLICT : (receipt.errorMessage ?? 'Step failed.');
}

/**
 * What a step's file must still be: the state the user reviewed, moved on only by this plan's own
 * earlier steps. Steps reviewed against different states of one file are never chained.
 */
function expectedTarget(
	proposal: ProposalRow,
	index: number,
	written: readonly StepRecoveryPoint[],
): ProposedTarget | undefined {
	const target = proposal.payload[index]?.target;
	if (!target) return undefined;
	const left = seedFileStates(written).get(target.fileId);
	const first = proposal.payload.find((step) => step.target?.fileId === target.fileId)?.target;
	if (!left || first?.version !== target.version || first.updatedAt !== target.updatedAt) return target;
	return { ...target, version: left.version ?? target.version, updatedAt: left.updatedAt.toISOString() };
}

/**
 * A lost connection can hide a commit that happened. The heartbeat waits for the step's row lock,
 * so the read behind it sees how that transaction really ended.
 */
async function receiptCommittedAnyway(proposalId: string, stepIndex: number) {
	await touchExecuting(proposalId);
	return (await listProposalSteps(proposalId)).find((step) => step.stepIndex === stepIndex);
}

/**
 * Execute the payload of a proposal already in `executing`. Returns the outcome the
 * client renders; never throws for a step's failure — that is a receipt, not an error.
 */
export async function executeProposal(proposal: ProposalRow, userId: string): Promise<ProposalOutcome> {
	const scopes = (proposal.consentScopes ?? []) as DeskToolScope[];
	const recorded = await listProposalSteps(proposal.id);
	const steps: ProposalStepReceipt[] = recorded.map(toStepReceipt);
	const written: StepRecoveryPoint[] = recorded.flatMap((row) => row.recovery ?? []);
	let failure: string | null = null;

	for (const [index, step] of proposal.payload.entries()) {
		// A receipt already present means this step ran in an execution that lost its
		// terminal transition; it is not run twice.
		const earlier = steps.find((s) => s.stepIndex === index);
		if (earlier) {
			if (earlier.kind === 'ok') continue;
			failure = failureOf(earlier);
			break;
		}

		let row: Awaited<ReturnType<typeof recordProposalStep>>;
		let afterCommit: (() => void) | undefined;
		try {
			row = await db.transaction(async (tx) => {
				// The fence: a run healed to failed('interrupted') while this one stalled must not
				// commit another step behind the terminal status.
				if (!(await lockExecuting(tx, proposal.id))) throw new Error(FAILURE_FENCED);
				// Replay under the scopes frozen when the plan was PROPOSED, never anything
				// supplied on the approving request — approval must not widen the reviewed grant.
				const outcome = await executeDeskToolCall(
					{ userId, scopes, handle: tx },
					step.toolName,
					step.args,
					expectedTarget(proposal, index, written),
				);
				if (outcome.ok) afterCommit = outcome.afterCommit;
				return recordProposalStep(tx, {
					proposalId: proposal.id,
					stepIndex: index,
					toolName: step.toolName,
					kind: outcome.ok ? 'ok' : outcome.kind,
					output: outcome.ok ? outcome.output : null,
					errorMessage: outcome.ok ? undefined : outcome.errorMessage,
					createdFileId:
						outcome.ok && outcome.output.created === true && typeof outcome.output.fileId === 'string'
							? outcome.output.fileId
							: undefined,
					recovery: outcome.ok ? outcome.recovery : undefined,
				});
			});
		} catch (err) {
			console.error(`[ai:proposal] step receipt not recorded ${describeFailure(err)}`);
			const committed = await receiptCommittedAnyway(proposal.id, index);
			if (!committed) {
				failure =
					err instanceof Error && err.message === FAILURE_FENCED ? FAILURE_FENCED : 'Step could not be recorded.';
				break;
			}
			row = committed;
		}

		afterCommit?.();
		const receipt = toStepReceipt(row);
		steps.push(receipt);
		if (row.recovery) written.push(row.recovery);
		if (receipt.kind !== 'ok') {
			failure = failureOf(receipt);
			break;
		}
		await touchExecuting(proposal.id);
	}

	const settled =
		(failure === null ? await markExecuted(proposal.id) : await markFailed(proposal.id, failure)) ??
		(await getProposal(proposal.id));
	const status: ProposalStatus = settled?.status ?? 'failed';

	const receiptMessage = await persistReceiptMessage(proposal, userId, steps, status);
	return {
		id: proposal.id,
		status,
		steps,
		failureMessage: settled?.failureMessage ?? failure,
		effects: effectsOfReceipts(steps),
		receiptMessage,
		expiresAt: proposal.expiresAt.toISOString(),
		revert: null,
	};
}

async function persistReceiptMessage(
	proposal: ProposalRow,
	userId: string,
	steps: readonly ProposalStepReceipt[],
	status: ProposalStatus,
): Promise<ProposalReceiptMessage | null> {
	const text = receiptText(proposal, steps, status);
	const id = crypto.randomUUID();
	try {
		await saveMessages(proposal.conversationId, userId, [{ id, role: 'assistant', content: text }]);
		return { id, text };
	} catch (err) {
		// The receipts already hold the truth; a lost message only costs the transcript a line.
		console.error(`[ai:proposal] Failed to persist the receipt message ${describeFailure(err)}`);
		return null;
	}
}
