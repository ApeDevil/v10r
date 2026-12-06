/**
 * The failure classes an AI turn can end in (`budget`: the daily AI budget refused the next model
 * call — never a provider's limit, so it neither rotates providers nor cools one) — one vocabulary for the server classifier
 * (`#lib/server/ai/errors.ts`), the `[kind] message` text of a stream's `error` frame, the
 * `X-AI-Error-Kind` header of a turn that failed before streaming, and the `turnError` a partial
 * answer carries. A request the door refuses before any turn runs names an `AiRequestRefusal`
 * in the same header instead (S-2): the two vocabularies are declared, never free strings. Framework-free so the chat components can read it without crossing the
 * server boundary.
 */
export const AI_ERROR_KINDS = [
	'authentication',
	'rate_limit',
	'model',
	'context_length',
	'timeout',
	'unavailable',
	'budget',
	'unknown',
] as const;

export type AiErrorKind = (typeof AI_ERROR_KINDS)[number];

/**
 * Why the door refused a request before any turn ran: the conversation is not the caller's, the
 * caller is at their conversation limit, no provider is connected, a surface press was refused,
 * or a chatbot request carried no fresh user message. Body `error.code` and the
 * `X-AI-Error-Kind` header both name it.
 */
export const AI_REQUEST_REFUSALS = [
	'not_found',
	'limit_exceeded',
	'ai_unavailable',
	'surface_action_rejected',
	'not_a_user_turn',
] as const;

export type AiRequestRefusal = (typeof AI_REQUEST_REFUSALS)[number];

/**
 * Why an answer stopped short. Streamed as `message-metadata.turnError` when the failure
 * came AFTER content had reached the client — an `error` frame there would make the client
 * drop the partial answer, so the message closes normally and says what happened instead.
 * `message` is the user-safe text for `kind`; never provider prose.
 */
export interface TurnError {
	kind: AiErrorKind;
	message: string;
}

/**
 * The kind a stream's `error` frame names: its text is `[kind] user-safe message`
 * (`aiErrorFrameText` on the server). Null for any other text — a guard's JSON refusal
 * body, a network failure — which the client words on its own.
 */
export function parseAiErrorKind(text: string): AiErrorKind | null {
	const kind = /^\[(\w+)\]/.exec(text)?.[1];
	return kind && (AI_ERROR_KINDS as readonly string[]).includes(kind) ? (kind as AiErrorKind) : null;
}
