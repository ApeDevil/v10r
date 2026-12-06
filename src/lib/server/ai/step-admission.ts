/**
 * Step admission: the reserve-then-settle discipline of `budget.ts` applied to a chat turn,
 * whose size is unknown until it ends.
 *
 * A turn is a loop of model calls (steps), each re-sending the conversation so far. Reserving
 * the whole loop up front would hold several steps' worst case against a budget the turn rarely
 * spends; checking once and charging at the end let a parallel burst pass the gate before any
 * charge landed. Instead every step is admitted on its own, through `prepareStep`, the moment
 * before the SDK calls the model: it reserves the step's prompt as it is about to leave (the
 * instructions, the messages so far, the tool definitions) plus every output token it may write.
 * When the step ends, `settle` replaces the estimate with the provider's reported usage.
 *
 * - A refused step throws `AiError('budget')` from `prepareStep`: the SDK makes no model call,
 *   and the streaming helper neither rotates to another provider nor cools this one.
 * - A step that never ends (provider failure, timeout, a client that left) keeps its estimate:
 *   unknown usage is charged at the most it could have been.
 * - A fallback attempt after a failed one runs its own steps, so it reserves again.
 */
import type { LanguageModelUsage, ModelMessage } from 'ai';
import { estimateTextTokens, reportedUsage, reserveTokens, type TokenReservation } from './budget';
import { AiError } from './errors';

/**
 * Tokens one mounted tool's name, description and input schema add to every step's prompt. The
 * largest tool definitions in this repository serialize to under 1,200 characters.
 */
export const TOOL_DEFINITION_TOKENS = 400;

export interface StepAdmissionInput {
	/** The budget the turn is charged to: the signed-in account. */
	budgetId: string;
	/** The system prompt every step carries. */
	instructions: string;
	/** Tools mounted on the turn; zero for a tool-less turn. */
	toolCount: number;
	/** The per-step output cap the call is made with. */
	maxOutputTokens: number;
}

export interface StepAdmission {
	/** Reserve the next step before it runs. Throws `AiError('budget')` when refused. */
	admit(messages: readonly ModelMessage[]): Promise<void>;
	/** Settle the step that just ended to the usage the provider reported for it. */
	settle(usage: LanguageModelUsage | undefined): Promise<void>;
}

export function createStepAdmission(input: StepAdmissionInput): StepAdmission {
	const fixed =
		estimateTextTokens(input.instructions) + input.toolCount * TOOL_DEFINITION_TOKENS + input.maxOutputTokens;
	/** The reservation of the step in flight; a step that failed leaves its estimate charged. */
	let pending: TokenReservation | null = null;

	return {
		async admit(messages) {
			pending = null;
			const admission = await reserveTokens(input.budgetId, fixed + estimateTextTokens(JSON.stringify(messages)));
			if (!admission.admitted) throw new AiError('budget', admission.decision.reason, 'AI_BUDGET');
			pending = admission.reservation;
		},
		async settle(usage) {
			// Taken synchronously, so the next step's admission can never be settled by this call.
			const reservation = pending;
			pending = null;
			if (reservation) await reservation.settle(reportedUsage(usage));
		},
	};
}

/**
 * A `prepareStep` that admits each step before running `inner` (the step-budget policy, when the
 * turn mounts tools). Pass the result as the `prepareStep` option of every turn's call, tool-less
 * ones included.
 */
export function admittedSteps<Result = undefined>(
	admission: StepAdmission,
	inner?: (options: { stepNumber: number }) => Result,
): (options: { stepNumber: number; messages: ModelMessage[] }) => Promise<Result | undefined> {
	return async (options) => {
		await admission.admit(options.messages);
		return inner?.(options);
	};
}
