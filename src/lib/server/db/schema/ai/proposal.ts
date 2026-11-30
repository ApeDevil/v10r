/**
 * AGENT PROPOSAL — Plan-before-execute state machine.
 *
 * A proposal is a "what the agent wants to do, pending user approval" record.
 * It has its own lifecycle — distinct from the `tool_call` record of what
 * actually ran — so queries like "what did the user approve at 3:42pm" or
 * "how many proposals were rejected last week" stay answerable.
 *
 * Exactly-once execution comes from the `status` state machine: `markExecuting`'s
 * conditional UPDATE moves a row out of `approved` once. A retried approval finds the
 * existing "executed" row and returns the step receipts (`agent_proposal_step`) instead
 * of re-running the payload.
 *
 * Ownership is explicit (P-7): `user_id` is the conversation's owner, held equal by the
 * composite FK `(conversation_id, user_id)`; the message is one of that conversation's
 * (composite FK `(message_id, conversation_id)`); and only the owner approves or reverts. The per-step record lives in its own table, written inside
 * the same transaction as the step's desk mutation — see `proposal-step.ts`.
 *
 * See `docs/blueprint/ai/harness-lens.md` for the broader context.
 */

import { sql } from 'drizzle-orm';
import { check, foreignKey, index, jsonb, text, timestamp, unique } from 'drizzle-orm/pg-core';
import type { DeskFileType } from '#lib/types/db-enums.ts';
import { user } from '../auth/_better-auth';
import { aiSchema, conversation, message } from './conversation';

export const proposalStatusEnum = aiSchema.enum('agent_proposal_status', [
	'pending',
	'approved',
	'rejected',
	'executing',
	'executed',
	'failed',
	'expired',
]);

// `low` was never assigned (riskTierOf answers medium or high) and was removed by an explicit
// migration (Stage 8B, P-15).
export const proposalRiskTierEnum = aiSchema.enum('agent_proposal_risk_tier', ['medium', 'high']);

/**
 * The undo of an executed plan. Null until claimed; one revert per proposal, so the
 * claim is a conditional UPDATE from null. Its per-step evidence is
 * `agent_proposal_revert_step`. Mirrored in `#lib/types/db-enums.ts`.
 */
export const proposalRevertStatusEnum = aiSchema.enum('agent_proposal_revert_status', [
	'reverting',
	'reverted',
	'revert_failed',
]);

/**
 * The reviewed baseline of a mutation step: the file the user saw on the PlanCard and
 * the version it had when the plan was proposed. Replay compares against THIS — never
 * a fresh read — so an edit made between review and approval surfaces as a conflict
 * instead of being overwritten by a plan that described an older document. Creates
 * have no baseline.
 */
export type ProposedTarget = {
	fileId: string;
	fileType: DeskFileType;
	name: string;
	/** `spreadsheet.version` / `markdown.version` / `record.version` at proposal time; null for a rename/delete. */
	version: number | null;
	/** `file.updatedAt` at proposal time — the rename/delete baseline. ISO string (jsonb). */
	updatedAt: string;
};

/** A single proposed tool call inside a proposal's payload. */
export type ProposedToolCall = {
	toolName: string;
	args: Record<string, unknown>;
	/** What the step does, as the PlanCard and the receipt say it: `Rename "Q2" → "Q3"`. */
	action: string;
	/** Optional model-supplied rationale for this specific step. */
	rationale?: string;
	/** Reviewed baseline; absent for creates. */
	target?: ProposedTarget;
	/** An external operation's own risk (`ExternalOperationRisk`), frozen with the step; absent for manifest tools. */
	risk?: 'read' | 'write' | 'destructive';
};

export const agentProposal = aiSchema.table(
	'agent_proposal',
	{
		/** Prefixed `prp_`. */
		id: text('id').primaryKey(),
		conversationId: text('conversation_id').notNull(),
		/** The owner: the conversation's user. The authorization subject of every transition. */
		userId: text('user_id').notNull(),
		/** The assistant message that generated this proposal (of the same conversation). */
		messageId: text('message_id').notNull(),
		status: proposalStatusEnum('status').notNull().default('pending'),
		riskTier: proposalRiskTierEnum('risk_tier').notNull().default('medium'),
		/** Proposed tool calls, in execution order. */
		payload: jsonb('payload').notNull().$type<ProposedToolCall[]>(),
		/**
		 * Scopes granted at the moment the plan was proposed.
		 *
		 * Approval happens in a separate request, so replaying with whatever the
		 * client sends at approve time would let the grant be widened after the
		 * user reviewed the plan. Freezing it here binds the approval to the
		 * permissions the plan was actually shown under.
		 */
		consentScopes: jsonb('consent_scopes').notNull().default([]).$type<string[]>(),
		/** Model's explanation of the plan — shown in the PlanCard UI. */
		rationale: text('rationale').notNull().default(''),
		/** Who approved the proposal, if approved. */
		approvedBy: text('approved_by').references(() => user.id, { onDelete: 'set null' }),
		approvedAt: timestamp('approved_at', { withTimezone: true }),
		rejectedReason: text('rejected_reason'),
		executedAt: timestamp('executed_at', { withTimezone: true }),
		/**
		 * Why status is `failed`: the failing step's message, `'conflict'` when a step's
		 * reviewed baseline no longer matched, or `'interrupted'` when an `executing` row
		 * outlived its lease (the process died between a step and its terminal transition).
		 */
		failureMessage: text('failure_message'),
		/** The undo of this plan, once claimed — see `ai/proposals/revert-proposal.ts`. */
		revertStatus: proposalRevertStatusEnum('revert_status'),
		/** Who asked for the undo. Set null on erasure, like `approvedBy`. */
		revertedBy: text('reverted_by').references(() => user.id, { onDelete: 'set null' }),
		/** When the undo reached a terminal revert status. */
		revertedAt: timestamp('reverted_at', { withTimezone: true }),
		/** Auto-expire pending proposals. Stops stale approvals long after the UI context is gone. */
		expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
		updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
	},
	(table) => [
		index('agent_proposal_conv_status_idx').on(table.conversationId, table.status),
		// Partial index — only track unresolved proposals for the expiry sweep.
		index('agent_proposal_pending_expiry_idx').on(table.expiresAt).where(sql`${table.status} = 'pending'`),
		index('agent_proposal_user_idx').on(table.userId),
		index('agent_proposal_message_idx').on(table.messageId),
		foreignKey({
			name: 'agent_proposal_conversation_owner_fk',
			columns: [table.conversationId, table.userId],
			foreignColumns: [conversation.id, conversation.userId],
		}).onDelete('cascade'),
		foreignKey({
			name: 'agent_proposal_message_conversation_fk',
			columns: [table.messageId, table.conversationId],
			foreignColumns: [message.id, message.conversationId],
		}).onDelete('cascade'),
		// Target of agent_external_operation's composite owner FK.
		unique('agent_proposal_id_owner_key').on(table.id, table.userId),
		check(
			'agent_proposal_owner_acts',
			sql`(${table.approvedBy} IS NULL OR ${table.approvedBy} = ${table.userId}) AND (${table.revertedBy} IS NULL OR ${table.revertedBy} = ${table.userId})`,
		),
		// Lifecycle coherence (P-17): each lifecycle fact exists exactly in the states that imply it.
		// The transitions live in `ai/proposals/lifecycle.ts`; these refuse a row no transition makes.
		check(
			'agent_proposal_approval_coherent',
			sql`(${table.approvedAt} IS NOT NULL) = (${table.status} IN ('approved', 'executing', 'executed', 'failed'))`,
		),
		check('agent_proposal_execution_coherent', sql`(${table.executedAt} IS NOT NULL) = (${table.status} = 'executed')`),
		check('agent_proposal_failure_coherent', sql`(${table.failureMessage} IS NOT NULL) = (${table.status} = 'failed')`),
		check('agent_proposal_rejection_coherent', sql`${table.rejectedReason} IS NULL OR ${table.status} = 'rejected'`),
		check(
			'agent_proposal_revert_coherent',
			sql`(${table.revertStatus} IS NULL OR ${table.status} IN ('executed', 'failed'))
				AND (${table.revertedBy} IS NULL OR ${table.revertStatus} IS NOT NULL)
				AND ((${table.revertedAt} IS NOT NULL) = COALESCE(${table.revertStatus} IN ('reverted', 'revert_failed'), false))`,
		),
	],
);
